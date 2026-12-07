#!/usr/bin/env node
/**
 * Read / serve the privacy-stripped public status JSON written by the app
 * (Settings → 公開投資狀態檔). Runs on Node 22.18+ / 24 with built-in type
 * stripping, no dependencies:
 *
 *   npm run public-status -- print  [file]          # validated JSON to stdout
 *   npm run public-status -- check  [file]          # validate + one-line summary
 *   npm run public-status -- serve  [file] [--port 8787] [--host 127.0.0.1]
 *
 * file defaults to $FT_PUBLIC_STATUS_JSON, then ./finance-tracker-public.json.
 * Every read is re-checked with the same privacy guard the app uses; a file
 * that fails is never printed or served.
 *
 * HTTP API (serve):
 *   GET /public-status.json   latest file (re-read on every request)
 *   GET /health               { ok, generated_at, age_minutes }
 * Set PUBLIC_STATUS_TOKEN to require `Authorization: Bearer <token>`.
 */

import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { assertPublicSafe } from '../src/domain/publicStatusGuard.ts';

const KIND = 'finance-tracker/public-status';

interface Loaded {
  doc: Record<string, unknown>;
  text: string;
  mtime: Date;
}

async function load(file: string): Promise<Loaded> {
  const [raw, info] = await Promise.all([readFile(file, 'utf8'), stat(file)]);
  const doc = JSON.parse(raw) as Record<string, unknown>;
  if (doc?.kind !== KIND) throw new Error(`not a public status file (kind != ${KIND})`);
  assertPublicSafe(doc);
  return { doc, text: JSON.stringify(doc, null, 2) + '\n', mtime: info.mtime };
}

function ageMinutes(doc: Record<string, unknown>): number | null {
  const t = Date.parse(String(doc.generated_at ?? ''));
  return Number.isNaN(t) ? null : Math.round((Date.now() - t) / 60000);
}

function parseArgs(argv: string[]) {
  const [command = 'help', ...rest] = argv;
  const opts: Record<string, string> = {};
  const positional: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i].startsWith('--')) opts[rest[i].slice(2)] = rest[++i] ?? '';
    else positional.push(rest[i]);
  }
  const file = resolve(positional[0] ?? process.env.FT_PUBLIC_STATUS_JSON ?? 'finance-tracker-public.json');
  return { command, opts, file };
}

function serve(file: string, host: string, port: number) {
  const token = process.env.PUBLIC_STATUS_TOKEN;
  const server = createServer(async (req, res) => {
    const send = (status: number, body: string, headers: Record<string, string> = {}) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...headers,
      });
      res.end(body);
    };
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, '{"error":"method not allowed"}');
    if (token && req.headers.authorization !== `Bearer ${token}`) {
      return send(401, '{"error":"unauthorized"}');
    }
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    try {
      if (path === '/public-status.json' || path === '/') {
        const { text, mtime } = await load(file);
        return send(200, text, { 'Last-Modified': mtime.toUTCString() });
      }
      if (path === '/health') {
        const { doc } = await load(file);
        return send(200, JSON.stringify({ ok: true, generated_at: doc.generated_at, age_minutes: ageMinutes(doc) }));
      }
      return send(404, '{"error":"not found"}');
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code === 'ENOENT' ? 404 : 500;
      return send(code, JSON.stringify({ error: (e as Error).message.replace(file, '<file>') }));
    }
  });
  server.listen(port, host, () => {
    console.error(`serving ${file}\n  http://${host}:${port}/public-status.json${token ? '  (bearer token required)' : ''}`);
  });
}

async function main() {
  const { command, opts, file } = parseArgs(process.argv.slice(2));
  switch (command) {
    case 'print': {
      process.stdout.write((await load(file)).text);
      break;
    }
    case 'check': {
      const { doc } = await load(file);
      const holdings = Array.isArray(doc.holdings) ? doc.holdings.length : 0;
      console.log(`ok  generated_at=${doc.generated_at}  age_minutes=${ageMinutes(doc)}  holdings=${holdings}`);
      break;
    }
    case 'serve': {
      serve(file, opts.host ?? '127.0.0.1', Number(opts.port ?? 8787));
      break;
    }
    default:
      console.error('usage: public-status <print|check|serve> [file] [--port 8787] [--host 127.0.0.1]');
      process.exitCode = command === 'help' ? 0 : 2;
  }
}

main().catch((e: Error) => {
  console.error(`public-status: ${e.message}`);
  process.exitCode = 1;
});

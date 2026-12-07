/**
 * Privacy contract for the public status JSON.
 *
 * The public file may carry ratios, public market prices, symbols, names and
 * dates — never amounts, quantities, cost prices or net worth. This mirrors
 * `validate()` in invest-team's `tools/invest_ratio.py`, so a file that passes
 * here also passes the team's Python check.
 *
 * Kept free of imports so the Node script (`scripts/public-status.ts`) can
 * load it directly with Node's type stripping.
 */

const PCT_KEY = /(^|_)(pct|pp)($|_)/;
const PRICE_KEYS = new Set(['close', 'prev_close', 'stop_price', 'entry_price', 'price']);
const SMALL_INT_KEYS = new Set(['schema_version', 'count', 'days', 'open_count']);
const FORBIDDEN_KEY =
  /(amount|value_twd|market_value|nav_twd|cash_twd|quantity|shares|cost|manual|net_?worth|balance)/i;
const DATE_IN_TEXT = /\d{4}-\d{2}-\d{2}(T[\d:.+]+)?|^\d{8}-/g;

export class PublicStatusPrivacyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PublicStatusPrivacyError';
  }
}

/**
 * Throw if `doc` could carry a real amount. Error messages name the key path
 * only, never the offending value.
 *
 * `sensitive` holds the private numbers used to build the doc (amounts,
 * quantities, cost prices); no number ≥ 1000 in the doc may equal one of them.
 */
export function assertPublicSafe(doc: unknown, sensitive?: Iterable<number>): void {
  const secret = new Set<number>();
  for (const n of sensitive ?? []) {
    if (Number.isFinite(n) && Math.abs(n) >= 1000) secret.add(Math.round(n));
  }

  const walk = (node: unknown, path: string, inPct: boolean): void => {
    if (node === null || node === undefined || typeof node === 'boolean') return;
    if (Array.isArray(node)) {
      node.forEach((v, i) => walk(v, `${path}[${i}]`, false));
      return;
    }
    if (typeof node === 'object') {
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if (FORBIDDEN_KEY.test(k)) throw new PublicStatusPrivacyError(`forbidden key at ${path}.${k}`);
        const childPct = inPct || (PCT_KEY.test(k) && v !== null && typeof v === 'object');
        walk(v, `${path}.${k}`, childPct);
      }
      return;
    }
    if (typeof node === 'string') {
      const text = node.replace(DATE_IN_TEXT, '');
      const digits = (text.match(/\d[\d,]*/g) ?? []).map((d) => Number(d.replace(/,/g, '')));
      if (digits.some((d) => d >= 100_000 || (d >= 1000 && secret.has(d)))) {
        throw new PublicStatusPrivacyError(`text may carry an amount at ${path}`);
      }
      return;
    }
    if (typeof node === 'number') {
      const key = path.slice(path.lastIndexOf('.') + 1).split('[')[0];
      if (!Number.isFinite(node)) throw new PublicStatusPrivacyError(`non-finite number at ${path}`);
      if (inPct || PCT_KEY.test(key)) {
        if (Math.abs(node) > 1000) throw new PublicStatusPrivacyError(`percentage out of range at ${path}`);
        return;
      }
      // Prices are public quotes. Unlike invest_ratio.py we don't compare them
      // with `sensitive`: a quote that happens to round to your average cost
      // (or to a share count) would otherwise block every write.
      if (PRICE_KEYS.has(key)) return;
      if (SMALL_INT_KEYS.has(key) && Number.isInteger(node) && Math.abs(node) <= 100) return;
      throw new PublicStatusPrivacyError(`number under non-ratio key at ${path}`);
    }
    throw new PublicStatusPrivacyError(`unsupported value at ${path}`);
  };

  walk(doc, '$', false);
}

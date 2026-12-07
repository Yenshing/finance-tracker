/**
 * The "public status file": a second FSA-linked .json that receives the
 * privacy-stripped portfolio (see domain/publicStatus.ts) every time quotes
 * are refreshed. External tools read that file, or the HTTP server in
 * `scripts/public-status.ts`, instead of the full backup.
 */

import { settingsRepo } from '../../db/repositories/settingsRepo';
import type { PublicStatusFileMeta } from '../../db/types';
import { buildPublicStatus, type PublicStatus } from '../../domain/publicStatus';
import { mute } from './changeTracker';
import { isFileSyncSupported } from './fileSync';
import { withTimeout } from '../../lib/withTimeout';

const PERMISSION_TIMEOUT_MS = 10_000;
const WRITE_TIMEOUT_MS = 10_000;

export const PUBLIC_STATUS_FILE_NAME = 'finance-tracker-public.json';

export async function pickPublicStatusFile(): Promise<PublicStatusFileMeta | null> {
  if (!isFileSyncSupported()) {
    throw new Error('此瀏覽器不支援連結檔案（需要 Chrome / Edge）');
  }
  try {
    const handle = await window.showSaveFilePicker!({
      suggestedName: PUBLIC_STATUS_FILE_NAME,
      types: [{ description: 'Public status JSON', accept: { 'application/json': ['.json'] } }],
    });
    const meta: PublicStatusFileMeta = { handle, name: handle.name, linkedAt: Date.now() };
    await settingsRepo.setPublicStatusFile(meta);
    return meta;
  } catch (e) {
    if ((e as DOMException).name === 'AbortError') return null;
    throw e;
  }
}

export async function unlinkPublicStatusFile(): Promise<void> {
  await settingsRepo.clearPublicStatusFile();
}

/**
 * Make sure we may write the linked file.
 *
 * With `prompt: true` (Settings → 立即寫入) a missing permission is requested;
 * call it at the very start of a click handler, since `requestPermission`
 * needs the click's user activation. The browser's prompt is easy to miss and
 * the promise stays pending until it is answered, so background callers (the
 * dashboard refresh) pass `prompt: false` and only check.
 *
 * Returns null when no file is linked.
 */
export async function preparePublicStatusFile(
  { prompt }: { prompt: boolean } = { prompt: true },
): Promise<{ meta: PublicStatusFileMeta; granted: boolean } | null> {
  const { publicStatusFile: meta } = await settingsRepo.get();
  if (!meta) return null;
  // Each step is time-boxed and named, so a hang says where it happened.
  let state = await withTimeout(
    meta.handle.queryPermission({ mode: 'readwrite' }),
    PERMISSION_TIMEOUT_MS,
    '查詢寫入權限',
  );
  if (state !== 'granted' && prompt) {
    try {
      state = await withTimeout(
        meta.handle.requestPermission({ mode: 'readwrite' }),
        PERMISSION_TIMEOUT_MS,
        '請求寫入權限（瀏覽器沒有回應）',
      );
    } catch (e) {
      // Timed out: surface it. Anything else is "no user activation left".
      if ((e as Error).message.includes('逾時')) throw e;
    }
  }
  return { meta, granted: state === 'granted' };
}

/** Build the public status from the live DB and write it to the linked file. */
export async function writePublicStatusFile(meta: PublicStatusFileMeta): Promise<PublicStatus> {
  const status = await withTimeout(buildPublicStatus(), WRITE_TIMEOUT_MS, '產生公開狀態');
  const writable = await withTimeout(meta.handle.createWritable(), WRITE_TIMEOUT_MS, '開啟檔案寫入');
  try {
    await withTimeout(
      writable.write(JSON.stringify(status, null, 2) + '\n'),
      WRITE_TIMEOUT_MS,
      '寫入檔案',
    );
  } finally {
    await withTimeout(writable.close(), WRITE_TIMEOUT_MS, '關閉檔案');
  }
  // Don't let the bookkeeping write trigger a backup-file sync of its own.
  await mute(() => settingsRepo.updatePublicStatusWriteAt(Date.now()));
  return status;
}

/** Fallback for browsers without FSA: download the current public status. */
export async function downloadPublicStatus(): Promise<void> {
  const status = await buildPublicStatus();
  const blob = new Blob([JSON.stringify(status, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = PUBLIC_STATUS_FILE_NAME;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

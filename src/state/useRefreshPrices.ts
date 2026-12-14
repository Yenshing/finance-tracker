import { useState } from 'react';
import { db } from '../db/database';
import { fetchAndCacheMany } from '../services/prices/proxyClient';
import { fetchAndCacheCryptos } from '../services/prices/coingeckoClient';
import { fetchAndCacheFx } from '../services/fx/erApiClient';
import { takeSnapshot } from '../domain/takeSnapshot';
import {
  preparePublicStatusFile,
  writePublicStatusFile,
} from '../services/io/publicStatusFile';
import { withTimeout } from '../lib/withTimeout';

/** Longest any single local step (snapshot, file write) may take. */
const STEP_TIMEOUT_MS = 15_000;

export interface RefreshState {
  loading: boolean;
  lastRunAt: number | null;
  errors: string[];
}

export function useRefreshPrices() {
  const [state, setState] = useState<RefreshState>({
    loading: false,
    lastRunAt: null,
    errors: [],
  });

  async function refresh() {
    setState((s) => ({ ...s, loading: true, errors: [] }));
    const errors: string[] = [];

    try {
      const [fxResult, stockErrors, cryptoErrors] = await Promise.all([
        fetchAndCacheFx(),
        refreshStockPrices().catch((e) => [`股價：${(e as Error).message}`]),
        refreshCryptoPrices().catch((e) => [`加密貨幣：${(e as Error).message}`]),
      ]);

      errors.push(...stockErrors, ...cryptoErrors);
      if (!fxResult.ok) errors.push(`匯率：${fxResult.error ?? '失敗'}`);

      // After fresh data lands in caches, refresh today's snapshot too.
      try {
        await withTimeout(takeSnapshot('auto'), STEP_TIMEOUT_MS, '快照');
      } catch (e) {
        errors.push(`快照：${(e as Error).message}`);
      }

      // Privacy-stripped status for external tools (Settings → 公開投資狀態檔).
      try {
        // Only check: a permission prompt here is easy to miss and would hang
        // the refresh. Granting happens in Settings → 立即寫入.
        const publicFile = await withTimeout(
          preparePublicStatusFile({ prompt: false }),
          STEP_TIMEOUT_MS,
          '檢查寫入權限',
        );
        if (publicFile && !publicFile.granted) {
          errors.push('公開狀態檔：沒有寫入權限，請到設定頁按「立即寫入」，在瀏覽器詢問時選「每次造訪都允許」');
        } else if (publicFile) {
          await withTimeout(writePublicStatusFile(publicFile.meta), STEP_TIMEOUT_MS, '寫檔');
        }
      } catch (e) {
        errors.push(`公開狀態檔：${(e as Error).message}`);
      }
    } catch (e) {
      errors.push(`更新失敗：${(e as Error).message}`);
    } finally {
      setState({ loading: false, lastRunAt: Date.now(), errors });
    }
  }

  return { ...state, refresh };
}

async function refreshStockPrices(): Promise<string[]> {
  const assets = await db.assets.toArray();
  const symbols = assets
    .filter((a) => !a.archivedAt && a.type === 'stock' && a.symbol)
    .map((a) => a.symbol!);
  if (symbols.length === 0) return [];
  const results = await fetchAndCacheMany(symbols);
  return results
    .filter((r) => !r.ok)
    .map((r) => `${r.symbol}：${r.error ?? '失敗'}`);
}

async function refreshCryptoPrices(): Promise<string[]> {
  const assets = await db.assets.toArray();
  const ids = assets
    .filter((a) => !a.archivedAt && a.type === 'crypto' && a.symbol)
    .map((a) => a.symbol!);
  if (ids.length === 0) return [];
  const results = await fetchAndCacheCryptos(ids);
  return results
    .filter((r) => !r.ok)
    .map((r) => `${r.symbol}：${r.error ?? '失敗'}`);
}

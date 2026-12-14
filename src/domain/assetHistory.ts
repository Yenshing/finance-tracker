import type { Snapshot } from '../db/types';

export interface AssetHistoryRow {
  takenAt: number;
  localDate: string;
  /** Value in base currency; undefined when this snapshot has no value for the asset. */
  value: number | undefined;
  /** Units held then (stock / crypto); undefined for other assets or gaps. */
  quantity: number | undefined;
  carried: boolean;
  [key: string]: number | string | boolean | undefined;
}

/**
 * One asset's value over time, from snapshots that recorded per-asset values
 * (`holdings`). Snapshots older than that, or in another base currency, are
 * left out rather than shown as 0.
 */
export function assetHistory(
  snapshots: Snapshot[],
  assetId: number,
  base: string,
): AssetHistoryRow[] {
  return snapshots
    .filter((s) => s.baseCurrency === base && s.holdings !== undefined)
    .map((s) => {
      const h = s.holdings!.find((x) => x.assetId === assetId);
      return {
        takenAt: s.takenAt,
        localDate: s.localDate,
        value: h?.valueInBase,
        quantity: h?.quantity,
        carried: h?.carried === true,
      };
    })
    .sort((a, b) => a.takenAt - b.takenAt);
}

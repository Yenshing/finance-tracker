import { describe, expect, it } from 'vitest';
import type { Snapshot } from '../src/db/types';
import { assetHistory } from '../src/domain/assetHistory';

function snap(day: number, extra: Partial<Snapshot>): Snapshot {
  return {
    takenAt: day * 86_400_000,
    localDate: `2026-12-${String(day).padStart(2, '0')}`,
    baseCurrency: 'TWD',
    totalNetWorth: 0,
    byCategory: { liquid: 0, investment: 0, fixed: 0 },
    source: 'auto',
    ...extra,
  };
}

describe('assetHistory', () => {
  it('reads one asset from snapshots with holdings, sorted by time', () => {
    const rows = assetHistory(
      [
        snap(9, { holdings: [{ assetId: 7, valueInBase: 120, quantity: 2, carried: true }] }),
        snap(5, {}), // predates per-asset values
        snap(8, { holdings: [{ assetId: 7, valueInBase: 100 }, { assetId: 8, valueInBase: 1 }] }),
        snap(10, { holdings: [{ assetId: 8, valueInBase: 1 }] }), // asset 7 missing
        snap(11, { baseCurrency: 'USD', holdings: [{ assetId: 7, valueInBase: 4 }] }),
      ],
      7,
      'TWD',
    );
    expect(rows.map((r) => [r.localDate, r.value, r.quantity, r.carried])).toEqual([
      ['2026-12-08', 100, undefined, false],
      ['2026-12-09', 120, 2, true],
      ['2026-12-10', undefined, undefined, false],
    ]);
  });
});

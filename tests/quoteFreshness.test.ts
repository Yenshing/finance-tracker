import { describe, expect, it } from 'vitest';
import type { Asset } from '../src/db/types';
import type { AssetView } from '../src/domain/portfolio';
import { quoteFreshness } from '../src/domain/quoteFreshness';

// 13:30 Taipei close = 05:30 UTC.
const TW_CLOSE = (day: number) => Date.UTC(2026, 11, day, 5, 30);
// 16:00 New York close = 21:00 UTC (December, EST).
const US_CLOSE = (day: number) => Date.UTC(2026, 11, day, 21, 0);
const NOW = Date.UTC(2026, 11, 14, 12, 30); // Mon 2026-12-14 20:30 Taipei

let nextId = 1;
function view(asset: Partial<Asset>, pricedAt: number | null, source: AssetView['source'] = 'cache'): AssetView {
  return {
    asset: {
      id: nextId++,
      category: 'investment',
      type: 'stock',
      name: 'x',
      currency: 'TWD',
      createdAt: 0,
      updatedAt: 0,
      ...asset,
    } as Asset,
    valueInAssetCurrency: 1,
    valueInBase: 1,
    pricedAt,
    stale: false,
    source,
  };
}

describe('quoteFreshness', () => {
  it('flags a listed TW quote behind an OTC one', () => {
    const listed = view({ symbol: '2330.TW', broker: 'tw_broker' }, TW_CLOSE(11));
    const otc = view({ symbol: '6488.TW', broker: 'tw_broker' }, TW_CLOSE(14));
    const ages = quoteFreshness([listed, otc], NOW);
    expect(ages.get(listed.asset.id!)).toMatchObject({ quoteDate: '2026-12-11', latestDate: '2026-12-14', outdated: true });
    expect(ages.get(otc.asset.id!)?.outdated).toBe(false);
  });

  it('compares markets separately, in their own time zones', () => {
    // Friday's US close is the latest US quote on Monday evening in Taipei.
    const us = view({ symbol: 'AAPL', broker: 'sub_broker', currency: 'USD' }, US_CLOSE(11));
    const tw = view({ symbol: '2330.TW', broker: 'tw_broker' }, TW_CLOSE(14));
    const ages = quoteFreshness([us, tw], NOW);
    expect(ages.get(us.asset.id!)).toMatchObject({ quoteDate: '2026-12-11', outdated: false });
    expect(ages.get(tw.asset.id!)?.outdated).toBe(false);
  });

  it('falls back to age when every quote in a market is equally old', () => {
    const a = view({ symbol: '2330.TW', broker: 'tw_broker' }, TW_CLOSE(4));
    const b = view({ symbol: '0050.TW', broker: 'tw_broker' }, TW_CLOSE(4));
    const ages = quoteFreshness([a, b], NOW);
    expect(ages.get(a.asset.id!)?.outdated).toBe(true);
    expect(ages.get(b.asset.id!)?.outdated).toBe(true);
  });

  it('flags crypto older than 36 hours', () => {
    const fresh = view({ type: 'crypto', symbol: 'bitcoin', currency: 'USD' }, NOW - 3_600_000);
    const old = view({ type: 'crypto', symbol: 'ethereum', currency: 'USD' }, NOW - 40 * 3_600_000);
    const ages = quoteFreshness([fresh, old], NOW);
    expect(ages.get(fresh.asset.id!)?.outdated).toBe(false);
    expect(ages.get(old.asset.id!)?.outdated).toBe(true);
  });

  it('skips manual prices, unpriced and non-market assets', () => {
    const manual = view({ symbol: '2330.TW', broker: 'tw_broker' }, TW_CLOSE(1), 'manual');
    const unpriced = view({ symbol: '0050.TW', broker: 'tw_broker' }, null, null);
    const cash = view({ type: 'cash', category: 'liquid' }, TW_CLOSE(1), null);
    expect(quoteFreshness([manual, unpriced, cash], NOW).size).toBe(0);
  });
});

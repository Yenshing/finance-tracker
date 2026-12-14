import { afterEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/database';
import { assetsRepo } from '../src/db/repositories/assetsRepo';
import { buildPublicStatus } from '../src/domain/publicStatus';
import { assertPublicSafe, PublicStatusPrivacyError } from '../src/domain/publicStatusGuard';
import { takeSnapshot } from '../src/domain/takeSnapshot';

afterEach(async () => {
  await db.assets.clear();
  await db.snapshots.clear();
  await db.priceCache.clear();
  await db.fxCache.clear();
  await db.settings.clear();
});

async function seed() {
  await assetsRepo.create({
    category: 'liquid',
    type: 'cash',
    name: 'Bank TWD',
    currency: 'TWD',
    manualValue: 400_000,
  });
  await assetsRepo.create({
    category: 'investment',
    type: 'stock',
    name: 'TSMC',
    currency: 'TWD',
    symbol: '2330.TW',
    quantity: 300,
    broker: 'tw_broker',
    avgCost: 800,
  });
  await assetsRepo.create({
    category: 'investment',
    type: 'stock',
    name: 'Apple',
    currency: 'USD',
    symbol: 'AAPL',
    quantity: 20,
    broker: 'sub_broker',
  });
  await assetsRepo.create({
    category: 'investment',
    type: 'stock',
    name: 'NoQuote',
    currency: 'TWD',
    symbol: '9999.TW',
    quantity: 1,
    broker: 'tw_broker',
  });
  const now = Date.now();
  await db.priceCache.bulkPut([
    { symbol: '2330.TW', price: 1000, currency: 'TWD', fetchedAt: now },
    { symbol: 'AAPL', price: 250, currency: 'USD', fetchedAt: now },
  ]);
  await db.fxCache.put({ pair: 'USD->TWD', from: 'USD', to: 'TWD', rate: 30, fetchedAt: now });
  await takeSnapshot('auto');
}

describe('buildPublicStatus', () => {
  it('reports ratios and prices but no private numbers', async () => {
    await seed();
    const s = await buildPublicStatus();

    // NAV = 400k cash + 300k TSMC + 150k AAPL = 850k
    expect(s.category_pct_nav).toEqual({ liquid: 47.06, investment: 52.94, fixed: 0 });
    expect(s.investment_bucket_pct_investment.tw_stock).toBe(66.67);
    expect(s.investment_bucket_pct_investment.us_sub_broker).toBe(33.33);

    const tsmc = s.holdings.find((h) => h.symbol === '2330.TW')!;
    expect(tsmc).toMatchObject({
      bucket: 'tw_stock',
      price: 1000,
      price_source: 'quote',
      weight_pct_nav: 35.29,
      weight_pct_bucket: 100,
      unrealized_pnl_pct: 25,
    });
    expect(s.holdings[0].name).toBe('Bank TWD'); // sorted by weight
    expect(s.data_quality.missing_price_symbols).toEqual(['9999.TW']);
    expect(s.snapshots).toHaveLength(1);
    expect(s.snapshots[0].category_pct_nav?.liquid).toBe(47.06);

    const text = JSON.stringify(s);
    for (const secret of ['850000', '400000', '300000', '150000', '"quantity"', 'avgCost', 'manualValue', 'NetWorth']) {
      expect(text).not.toContain(secret);
    }
    expect(() => assertPublicSafe(s)).not.toThrow();
  });

  it('lists per-holding weights in snapshots, sold holdings included', async () => {
    await seed();
    // Sell Apple after the snapshot: archived, but the snapshot still names it.
    const apple = (await db.assets.where('symbol').equals('AAPL').first())!;
    await db.assets.update(apple.id!, { archivedAt: Date.now() });

    const s = await buildPublicStatus();
    const holdings = s.snapshots[0].holdings!;
    expect(holdings[0]).toEqual({
      symbol: null,
      name: 'Bank TWD',
      weight_pct_nav: 47.06,
      carried: false,
      outdated: false,
    });
    expect(holdings.find((h) => h.symbol === 'AAPL')).toMatchObject({ name: 'Apple', weight_pct_nav: 17.65 });
    expect(s.holdings.some((h) => h.symbol === 'AAPL')).toBe(false);
    expect(JSON.stringify(s)).not.toContain('valueInBase');
  });

  it('flags quotes older than the rest of their market', async () => {
    await seed();
    await assetsRepo.create({
      category: 'investment',
      type: 'stock',
      name: 'Old',
      currency: 'TWD',
      symbol: '0050.TW',
      quantity: 10,
      broker: 'tw_broker',
    });
    await db.priceCache.put({ symbol: '0050.TW', price: 50, currency: 'TWD', fetchedAt: Date.now() - 3 * 86_400_000 });

    const s = await buildPublicStatus();
    expect(s.data_quality.outdated_price_symbols).toEqual(['0050.TW']);
    expect(s.holdings.find((h) => h.symbol === '0050.TW')!.price_outdated).toBe(true);
    expect(s.holdings.find((h) => h.symbol === '2330.TW')!.price_outdated).toBe(false);
  });
});

describe('assertPublicSafe', () => {
  it.each([
    [{ total_net_worth: 1 }, /forbidden key/],
    [{ holdings: [{ quantity: 10 }] }, /forbidden key/],
    [{ value: 123 }, /non-ratio key/],
    [{ weight_pct_nav: 5000 }, /out of range/],
    [{ name: '帳戶 1,250,000' }, /text may carry an amount/],
  ])('rejects %j', (doc, msg) => {
    expect(() => assertPublicSafe(doc)).toThrow(PublicStatusPrivacyError);
    expect(() => assertPublicSafe(doc)).toThrow(msg);
  });

  it('rejects text equal to a known private number', () => {
    expect(() => assertPublicSafe({ name: 'lot 4321' }, [4321])).toThrow(/text may carry/);
  });

  it('accepts ratios, prices, dates and small schema ints', () => {
    expect(() =>
      assertPublicSafe({
        schema_version: 1,
        generated_at: '2026-11-07T15:02:11+08:00',
        category_pct_nav: { liquid: 40.5, investment: 59.5 },
        holdings: [{ symbol: '2330.TW', price: 1050, unrealized_pnl_pct: -3.2 }],
      }),
    ).not.toThrow();
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/database';
import { assetsRepo } from '../src/db/repositories/assetsRepo';
import { snapshotsRepo } from '../src/db/repositories/snapshotsRepo';
import { takeSnapshot } from '../src/domain/takeSnapshot';

afterEach(async () => {
  await db.assets.clear();
  await db.snapshots.clear();
  await db.priceCache.clear();
  await db.fxCache.clear();
  await db.settings.clear();
});

describe('takeSnapshot', () => {
  it('persists per-broker investment totals across all 5 buckets', async () => {
    await assetsRepo.create({
      category: 'liquid',
      type: 'cash',
      name: 'Bank TWD',
      currency: 'TWD',
      manualValue: 100_000,
    });
    await assetsRepo.create({
      category: 'investment',
      type: 'stock',
      name: 'TSMC',
      currency: 'TWD',
      symbol: '2330.TW',
      quantity: 100,
      broker: 'tw_broker',
      manualUnitPrice: 1_000,
    });
    await assetsRepo.create({
      category: 'investment',
      type: 'stock',
      name: 'Apple (sub_broker)',
      currency: 'TWD',
      symbol: 'AAPL',
      quantity: 10,
      broker: 'sub_broker',
      manualUnitPrice: 5_000,
    });
    await assetsRepo.create({
      category: 'investment',
      type: 'stock',
      name: 'Tesla (overseas)',
      currency: 'TWD',
      symbol: 'TSLA',
      quantity: 5,
      broker: 'overseas',
      manualUnitPrice: 8_000,
    });
    await assetsRepo.create({
      category: 'investment',
      type: 'custom',
      name: 'Private fund',
      currency: 'TWD',
      manualValue: 30_000,
    });

    await takeSnapshot('manual');

    const all = await snapshotsRepo.listAll();
    expect(all).toHaveLength(1);
    const snap = all[0];

    expect(snap.byInvestmentBucket).toBeDefined();
    expect(snap.byInvestmentBucket?.tw_stock).toBe(100_000);
    expect(snap.byInvestmentBucket?.us_sub_broker).toBe(50_000);
    expect(snap.byInvestmentBucket?.us_overseas).toBe(40_000);
    expect(snap.byInvestmentBucket?.crypto).toBe(0);
    expect(snap.byInvestmentBucket?.other).toBe(30_000);
    // Buckets sum to the investment category total.
    expect(snap.byCategory.investment).toBe(220_000);
  });
});

describe('takeSnapshot per-asset holdings', () => {
  async function tsmc(quantity: number) {
    return assetsRepo.create({
      category: 'investment',
      type: 'stock',
      name: 'TSMC',
      currency: 'TWD',
      symbol: '2330.TW',
      quantity,
      broker: 'tw_broker',
    });
  }

  it('records each asset with its quantity', async () => {
    const id = await tsmc(100);
    await db.priceCache.put({ symbol: '2330.TW', price: 1_000, currency: 'TWD', fetchedAt: Date.now() });

    await takeSnapshot('manual');

    const [snap] = await snapshotsRepo.listAll();
    expect(snap.holdings).toEqual([{ assetId: id, valueInBase: 100_000, quantity: 100 }]);
  });

  it('carries a missing quote forward, scaled to the current quantity', async () => {
    const id = await tsmc(200);
    const cash = await assetsRepo.create({
      category: 'liquid',
      type: 'cash',
      name: 'Bank',
      currency: 'TWD',
      manualValue: 50_000,
    });
    // Yesterday: 100 shares worth 100,000 (unit value 1,000).
    await db.snapshots.add({
      takenAt: Date.now() - 86_400_000,
      localDate: '2000-01-01',
      baseCurrency: 'TWD',
      totalNetWorth: 150_000,
      byCategory: { liquid: 50_000, investment: 100_000, fixed: 0 },
      holdings: [
        { assetId: id, valueInBase: 100_000, quantity: 100 },
        { assetId: cash, valueInBase: 50_000 },
      ],
      source: 'auto',
    });

    // No quote cached today.
    await takeSnapshot('auto');

    const today = (await snapshotsRepo.listAll()).at(-1)!;
    expect(today.byCategory.investment).toBe(200_000);
    expect(today.byInvestmentBucket?.tw_stock).toBe(200_000);
    expect(today.totalNetWorth).toBe(250_000);
    expect(today.holdings).toContainEqual({
      assetId: id,
      valueInBase: 200_000,
      quantity: 200,
      carried: true,
    });
  });

  it('leaves an asset with no previous value at 0 and does not record it', async () => {
    await tsmc(100);
    await takeSnapshot('auto');
    const [snap] = await snapshotsRepo.listAll();
    expect(snap.byCategory.investment).toBe(0);
    expect(snap.holdings).toEqual([]);
  });

  it('does not carry values across base currencies', async () => {
    const id = await tsmc(100);
    await db.snapshots.add({
      takenAt: Date.now() - 86_400_000,
      localDate: '2000-01-01',
      baseCurrency: 'USD',
      totalNetWorth: 3_000,
      byCategory: { liquid: 0, investment: 3_000, fixed: 0 },
      holdings: [{ assetId: id, valueInBase: 3_000, quantity: 100 }],
      source: 'auto',
    });
    await takeSnapshot('auto');
    const today = (await snapshotsRepo.listAll()).at(-1)!;
    expect(today.baseCurrency).toBe('TWD');
    expect(today.byCategory.investment).toBe(0);
  });
});

describe('takeSnapshot outdated quotes', () => {
  it('flags a quote older than the rest of its market and keeps its value', async () => {
    const listed = await assetsRepo.create({
      category: 'investment', type: 'stock', name: 'Listed', currency: 'TWD',
      symbol: '2330.TW', quantity: 10, broker: 'tw_broker',
    });
    const otc = await assetsRepo.create({
      category: 'investment', type: 'stock', name: 'OTC', currency: 'TWD',
      symbol: '6488.TW', quantity: 10, broker: 'tw_broker',
    });
    const now = Date.now();
    await db.priceCache.put({ symbol: '2330.TW', price: 100, currency: 'TWD', fetchedAt: now - 3 * 86_400_000 });
    await db.priceCache.put({ symbol: '6488.TW', price: 50, currency: 'TWD', fetchedAt: now });

    await takeSnapshot('auto');

    const [snap] = await snapshotsRepo.listAll();
    expect(snap.byCategory.investment).toBe(1_500);
    expect(snap.holdings).toContainEqual({ assetId: listed, valueInBase: 1_000, quantity: 10, outdated: true });
    expect(snap.holdings).toContainEqual({ assetId: otc, valueInBase: 500, quantity: 10 });
  });
});

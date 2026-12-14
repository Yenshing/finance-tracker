import { db } from '../db/database';
import { settingsRepo } from '../db/repositories/settingsRepo';
import { snapshotsRepo } from '../db/repositories/snapshotsRepo';
import { todayLocalDate } from '../lib/timezone';
import { VALID_CATEGORY_KEYS } from './categories';
import { buildPortfolioView } from './portfolio';
import { snapshotTotals } from './snapshotHoldings';
import { quoteFreshness } from './quoteFreshness';

/**
 * Compute current net-worth totals and upsert today's snapshot.
 * Idempotent: subsequent calls on the same local date overwrite the row.
 * Assets missing a quote or FX rate carry their value forward from the most
 * recent snapshot that has per-asset values (see snapshotHoldings.ts).
 */
export async function takeSnapshot(source: 'auto' | 'manual'): Promise<void> {
  const [settings, allAssets, prices, previous] = await Promise.all([
    settingsRepo.get(),
    db.assets.toArray(),
    db.priceCache.toArray(),
    snapshotsRepo.latestWithHoldings(),
  ]);

  const activeAssets = allAssets.filter(
    (a) => !a.archivedAt && VALID_CATEGORY_KEYS.has(a.category),
  );
  const priceMap = new Map(prices.map((p) => [p.symbol, p]));
  const portfolio = await buildPortfolioView(
    activeAssets,
    settings.baseCurrency,
    priceMap,
  );

  const outdatedIds = new Set(
    [...quoteFreshness(portfolio.assets).values()].filter((a) => a.outdated).map((a) => a.assetId),
  );
  // Values in another base currency can't be carried over.
  const totals = snapshotTotals(
    portfolio.assets,
    previous?.baseCurrency === settings.baseCurrency ? previous : undefined,
    outdatedIds,
  );

  await snapshotsRepo.upsertByLocalDate({
    takenAt: Date.now(),
    localDate: todayLocalDate(),
    baseCurrency: settings.baseCurrency,
    totalNetWorth: totals.totalNetWorth,
    byCategory: totals.byCategory,
    byInvestmentBucket: totals.byInvestmentBucket,
    holdings: totals.holdings,
    source,
  });
}

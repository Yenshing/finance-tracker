/**
 * Per-asset values for a snapshot, with missing quotes / FX filled in.
 *
 * Without this, an asset whose quote or FX rate is missing counts as 0 (or is
 * left out), and the trend chart shows a dip that never happened. Instead we
 * carry forward the asset's unit value from the previous snapshot, times the
 * quantity held now, and flag it `carried`.
 */

import type { Category, Snapshot, SnapshotHolding } from '../db/types';
import { bucketInvestmentTotals, type InvestmentBucketKey } from './investmentBuckets';
import type { AssetView } from './portfolio';

export interface SnapshotTotals {
  totalNetWorth: number;
  byCategory: Record<Category, number>;
  byInvestmentBucket: Record<InvestmentBucketKey, number>;
  holdings: SnapshotHolding[];
  /** Assets whose value came from the previous snapshot. */
  carriedCount: number;
  /** Assets with no value now and none to carry (left at 0 / out of totals). */
  missingCount: number;
  /** Assets whose quote looked outdated (value kept, flagged). */
  outdatedCount: number;
}

function isPriced(view: AssetView): boolean {
  return view.asset.type === 'stock' || view.asset.type === 'crypto';
}

function carriedValue(view: AssetView, prev: SnapshotHolding): number {
  const qty = view.asset.quantity;
  if (isPriced(view) && typeof qty === 'number' && prev.quantity && prev.quantity > 0) {
    return (prev.valueInBase / prev.quantity) * qty;
  }
  return prev.valueInBase;
}

export function snapshotTotals(
  views: AssetView[],
  previous?: Snapshot,
  /** Asset ids whose quote looked outdated (see quoteFreshness.ts). */
  outdatedIds: ReadonlySet<number> = new Set(),
): SnapshotTotals {
  const prevById = new Map((previous?.holdings ?? []).map((h) => [h.assetId, h]));
  let carriedCount = 0;
  let missingCount = 0;
  let outdatedCount = 0;
  const holdings: SnapshotHolding[] = [];

  const filled = views.map((view): AssetView => {
    const id = view.asset.id;
    const known = !view.stale && view.valueInBase !== null;
    const prev = id !== undefined ? prevById.get(id) : undefined;

    let valueInBase = view.valueInBase;
    let carried = false;
    if (!known) {
      if (prev) {
        valueInBase = carriedValue(view, prev);
        carried = true;
        carriedCount += 1;
      } else {
        missingCount += 1;
      }
    }

    // A missing value is not recorded: a later snapshot must not carry a 0.
    const outdated = known && id !== undefined && outdatedIds.has(id);
    if (outdated) outdatedCount += 1;
    if (id !== undefined && valueInBase !== null && (known || carried)) {
      holdings.push({
        assetId: id,
        valueInBase,
        ...(isPriced(view) && typeof view.asset.quantity === 'number' && { quantity: view.asset.quantity }),
        ...(carried && { carried: true }),
        ...(outdated && { outdated: true }),
      });
    }
    return valueInBase === view.valueInBase ? view : { ...view, valueInBase };
  });

  const byCategory: Record<Category, number> = { liquid: 0, investment: 0, fixed: 0 };
  let totalNetWorth = 0;
  for (const view of filled) {
    if (view.valueInBase === null) continue;
    byCategory[view.asset.category] += view.valueInBase;
    totalNetWorth += view.valueInBase;
  }

  return {
    totalNetWorth,
    byCategory,
    byInvestmentBucket: bucketInvestmentTotals(filled),
    holdings,
    carriedCount,
    missingCount,
    outdatedCount,
  };
}

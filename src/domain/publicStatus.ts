/**
 * "Public status": the portfolio with every private number removed.
 *
 * Same shape of information as the backup JSON (settings, assets, snapshots),
 * but amounts, quantities, cost prices and net worth are replaced by ratios.
 * What remains: % of net worth, % within category / bucket, unrealized P&L %,
 * public market prices, symbols, names and dates.
 *
 * The result always passes `assertPublicSafe` before it leaves this module.
 */

import { db } from '../db/database';
import { settingsRepo } from '../db/repositories/settingsRepo';
import type { Asset, AssetType, Category, Snapshot } from '../db/types';
import { VALID_CATEGORY_KEYS } from './categories';
import {
  INVESTMENT_BUCKETS,
  bucketInvestmentTotals,
  type InvestmentBucketKey,
} from './investmentBuckets';
import { buildPortfolioView, type PortfolioView } from './portfolio';
import { assertPublicSafe } from './publicStatusGuard';
import { quoteFreshness } from './quoteFreshness';

export const PUBLIC_STATUS_SCHEMA_VERSION = 1;
export const PUBLIC_STATUS_KIND = 'finance-tracker/public-status';

type PctMap<K extends string> = Record<K, number | null>;

export interface PublicHolding {
  symbol: string | null;
  name: string;
  category: Category;
  type: AssetType;
  /** Investment bucket (us_sub_broker / us_overseas / tw_stock / crypto / other); null outside investment. */
  bucket: InvestmentBucketKey | null;
  currency: string;
  /** Unit price (public market quote, or the manual unit price you entered). Only for stock / crypto. */
  price: number | null;
  price_as_of: string | null;
  price_source: 'quote' | 'manual' | 'missing' | null;
  /** The quote looks outdated (older than its market's newest quote, or past its normal update time). */
  price_outdated: boolean;
  weight_pct_nav: number | null;
  weight_pct_category: number | null;
  weight_pct_bucket: number | null;
  /** (price / average cost − 1) × 100; null when no average cost is recorded. */
  unrealized_pnl_pct: number | null;
}

export interface PublicSnapshotHolding {
  symbol: string | null;
  name: string;
  weight_pct_nav: number | null;
  /** Value carried forward from the previous snapshot (quote or FX rate was missing). */
  carried: boolean;
  /** Quote looked outdated when the snapshot was taken. */
  outdated: boolean;
}

export interface PublicSnapshot {
  date: string;
  category_pct_nav: PctMap<Category> | null;
  investment_bucket_pct_nav: PctMap<InvestmentBucketKey> | null;
  /** Per-holding weights; null for snapshots taken before per-asset values were recorded. */
  holdings: PublicSnapshotHolding[] | null;
}

export interface PublicStatus {
  schema_version: number;
  kind: typeof PUBLIC_STATUS_KIND;
  generated_at: string;
  as_of_date: string;
  base_currency: string;
  /** Latest quote time across priced holdings. */
  prices_as_of: string | null;
  category_pct_nav: PctMap<Category>;
  investment_bucket_pct_nav: PctMap<InvestmentBucketKey>;
  investment_bucket_pct_investment: PctMap<InvestmentBucketKey>;
  holdings: PublicHolding[];
  snapshots: PublicSnapshot[];
  data_quality: {
    /** Priced holdings with neither a quote nor a manual unit price. */
    missing_price_symbols: string[];
    /** Holdings left out of the ratios because no FX rate was available. */
    unconvertible_holdings: string[];
    /** Holdings whose quote looks outdated (see `price_outdated`). */
    outdated_price_symbols: string[];
  };
}

const CATEGORY_KEYS: Category[] = ['liquid', 'investment', 'fixed'];
const BUCKET_KEYS: InvestmentBucketKey[] = INVESTMENT_BUCKETS.map((b) => b.key);

function pct(part: number, whole: number): number | null {
  if (!whole || !Number.isFinite(part) || !Number.isFinite(whole)) return null;
  return Math.round((part / whole) * 10000) / 100;
}

function pctMap<K extends string>(keys: K[], totals: Record<K, number>, whole: number): PctMap<K> {
  return Object.fromEntries(keys.map((k) => [k, pct(totals[k], whole)])) as PctMap<K>;
}

/** ISO 8601 with the local UTC offset, e.g. 2026-11-07T15:02:11+08:00. */
export function isoLocal(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(Math.abs(n)).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  return (
    `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` +
    `T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}` +
    `${sign}${p(Math.trunc(off / 60))}:${p(off % 60)}`
  );
}

function unitPrice(asset: Asset, valueInAssetCurrency: number): number | null {
  if (asset.type !== 'stock' && asset.type !== 'crypto') return null;
  if (!asset.quantity) return null;
  return valueInAssetCurrency / asset.quantity;
}

type AssetLabel = Pick<Asset, 'symbol' | 'name'>;

function publicSnapshot(s: Snapshot, labels: Map<number, AssetLabel>): PublicSnapshot {
  const whole = s.totalNetWorth;
  return {
    date: s.localDate,
    category_pct_nav: whole ? pctMap(CATEGORY_KEYS, s.byCategory, whole) : null,
    investment_bucket_pct_nav:
      whole && s.byInvestmentBucket ? pctMap(BUCKET_KEYS, s.byInvestmentBucket, whole) : null,
    holdings: s.holdings
      ? s.holdings
          .map((h) => {
            const label = labels.get(h.assetId);
            return {
              symbol: label?.symbol ?? null,
              name: label?.name ?? `#${h.assetId}`,
              weight_pct_nav: whole ? pct(h.valueInBase, whole) : null,
              carried: h.carried === true,
              outdated: h.outdated === true,
            };
          })
          .sort((x, y) => (y.weight_pct_nav ?? -1) - (x.weight_pct_nav ?? -1))
      : null,
  };
}

/**
 * Pure part: turn an already-built portfolio view into the public document.
 *
 * `labels` names the assets in snapshot holdings, archived ones included
 * (a sold holding still appears in older snapshots); defaults to the
 * portfolio's own assets.
 */
export function toPublicStatus(
  portfolio: PortfolioView,
  snapshots: Snapshot[],
  now: number = Date.now(),
  labels?: Map<number, AssetLabel>,
): { status: PublicStatus; sensitive: number[] } {
  const nav = portfolio.netWorth;
  const bucketTotals = bucketInvestmentTotals(portfolio.assets);
  const investmentTotal = portfolio.byCategory.investment;

  // Every private number we touch; the guard refuses any of them in the output.
  const sensitive: number[] = [nav, ...Object.values(portfolio.byCategory), ...Object.values(bucketTotals)];

  let latestPriceAt: number | null = null;
  const missing: string[] = [];
  const unconvertible: string[] = [];
  const outdated: string[] = [];
  const ages = quoteFreshness(portfolio.assets, now);

  const holdings = portfolio.assets.map((v): PublicHolding => {
    const a = v.asset;
    sensitive.push(v.valueInAssetCurrency);
    if (v.valueInBase !== null) sensitive.push(v.valueInBase);
    if (a.quantity !== undefined) sensitive.push(a.quantity);
    if (a.avgCost !== undefined) sensitive.push(a.avgCost);
    if (a.manualValue !== undefined) sensitive.push(a.manualValue);

    const bucket = INVESTMENT_BUCKETS.find((b) => b.match(v))?.key ?? null;
    const priced = a.type === 'stock' || a.type === 'crypto';
    const price = v.source === null ? null : unitPrice(a, v.valueInAssetCurrency);
    if (priced && v.source === null) missing.push(a.symbol ?? a.name);
    if (v.valueInBase === null) unconvertible.push(a.symbol ?? a.name);
    const priceOutdated = a.id !== undefined && ages.get(a.id)?.outdated === true;
    if (priceOutdated) outdated.push(a.symbol ?? a.name);
    if (v.source === 'cache' && v.pricedAt !== null) {
      latestPriceAt = Math.max(latestPriceAt ?? 0, v.pricedAt);
    }

    const value = v.valueInBase;
    return {
      symbol: a.symbol ?? null,
      name: a.name,
      category: a.category,
      type: a.type,
      bucket,
      currency: a.currency,
      price: price === null ? null : Math.round(price * 10000) / 10000,
      price_as_of: priced && v.pricedAt !== null && v.source !== null ? isoLocal(v.pricedAt) : null,
      price_source: !priced ? null : v.source === 'cache' ? 'quote' : v.source === 'manual' ? 'manual' : 'missing',
      price_outdated: priceOutdated,
      weight_pct_nav: value === null ? null : pct(value, nav),
      weight_pct_category: value === null ? null : pct(value, portfolio.byCategory[a.category]),
      weight_pct_bucket: value === null || bucket === null ? null : pct(value, bucketTotals[bucket]),
      unrealized_pnl_pct:
        price !== null && a.avgCost ? Math.round((price / a.avgCost - 1) * 10000) / 100 : null,
    };
  });

  holdings.sort((x, y) => (y.weight_pct_nav ?? -1) - (x.weight_pct_nav ?? -1));

  for (const s of snapshots) {
    sensitive.push(s.totalNetWorth, ...Object.values(s.byCategory));
    if (s.byInvestmentBucket) sensitive.push(...Object.values(s.byInvestmentBucket));
    for (const h of s.holdings ?? []) {
      sensitive.push(h.valueInBase);
      if (h.quantity !== undefined) sensitive.push(h.quantity);
    }
  }

  const names =
    labels ??
    new Map(
      portfolio.assets.flatMap((v) => (v.asset.id === undefined ? [] : [[v.asset.id, v.asset] as const])),
    );

  const status: PublicStatus = {
    schema_version: PUBLIC_STATUS_SCHEMA_VERSION,
    kind: PUBLIC_STATUS_KIND,
    generated_at: isoLocal(now),
    as_of_date: isoLocal(now).slice(0, 10),
    base_currency: portfolio.base,
    prices_as_of: latestPriceAt === null ? null : isoLocal(latestPriceAt),
    category_pct_nav: pctMap(CATEGORY_KEYS, portfolio.byCategory, nav),
    investment_bucket_pct_nav: pctMap(BUCKET_KEYS, bucketTotals, nav),
    investment_bucket_pct_investment: pctMap(BUCKET_KEYS, bucketTotals, investmentTotal),
    holdings,
    snapshots: [...snapshots]
      .sort((x, y) => x.localDate.localeCompare(y.localDate))
      .map((s) => publicSnapshot(s, names)),
    data_quality: {
      missing_price_symbols: missing,
      unconvertible_holdings: unconvertible,
      outdated_price_symbols: outdated,
    },
  };

  assertPublicSafe(status, sensitive);
  return { status, sensitive };
}

/** Read the live DB (assets + price/FX caches + snapshots) and build the public document. */
export async function buildPublicStatus(now: number = Date.now()): Promise<PublicStatus> {
  const [settings, allAssets, prices, snapshots] = await Promise.all([
    settingsRepo.get(),
    db.assets.toArray(),
    db.priceCache.toArray(),
    db.snapshots.toArray(),
  ]);
  const active = allAssets.filter((a) => !a.archivedAt && VALID_CATEGORY_KEYS.has(a.category));
  const priceMap = new Map(prices.map((p) => [p.symbol, p]));
  const portfolio = await buildPortfolioView(active, settings.baseCurrency, priceMap);
  const labels = new Map(
    allAssets.flatMap((a) => (a.id === undefined ? [] : [[a.id, { symbol: a.symbol, name: a.name }] as const])),
  );
  return toPublicStatus(portfolio, snapshots, now, labels).status;
}

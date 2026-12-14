/**
 * Spot quotes that are older than they should be.
 *
 * A quote source can hand back yesterday's close without any error (e.g. the
 * TWSE OpenAPI list not refreshed for a day). We can't know the exchange
 * calendar, so we compare each quote with the newest quote in the same market:
 * if TPEx already has today's close and a listed stock still has Friday's, the
 * listed one is outdated. A market with a single holding falls back to age.
 */

import { BROKER_BY_CODE } from './brokers';
import type { AssetView } from './portfolio';

export type QuoteMarket = 'TW' | 'US' | 'CRYPTO';

export interface QuoteAge {
  assetId: number;
  market: QuoteMarket;
  /** Trading date of the quote in the market's time zone, YYYY-MM-DD. */
  quoteDate: string;
  /** Newest quote date among this market's holdings. */
  latestDate: string;
  outdated: boolean;
}

const MARKET_TZ: Record<QuoteMarket, string> = {
  TW: 'Asia/Taipei',
  US: 'America/New_York',
  CRYPTO: 'UTC',
};

/** Fallback for a market with nothing to compare against. */
const MAX_AGE_MS: Record<QuoteMarket, number> = {
  TW: 4 * 86_400_000, // covers an ordinary long weekend
  US: 4 * 86_400_000,
  CRYPTO: 36 * 3_600_000, // trades every day
};

export function quoteMarket(view: AssetView): QuoteMarket | null {
  const { asset } = view;
  if (asset.type === 'crypto') return 'CRYPTO';
  if (asset.type !== 'stock') return null;
  if (asset.broker) return BROKER_BY_CODE[asset.broker].market;
  return asset.symbol?.toUpperCase().endsWith('.TW') ? 'TW' : 'US';
}

function dateIn(ms: number, timeZone: string): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(ms));
}

/** Age of every fetched quote (manual prices and unpriced assets are skipped). */
export function quoteFreshness(views: AssetView[], now: number = Date.now()): Map<number, QuoteAge> {
  const quoted = views.flatMap((v) => {
    const market = quoteMarket(v);
    if (!market || v.source !== 'cache' || v.pricedAt === null || v.asset.id === undefined) return [];
    return [{ id: v.asset.id, market, pricedAt: v.pricedAt, date: dateIn(v.pricedAt, MARKET_TZ[market]) }];
  });

  const latest = new Map<QuoteMarket, string>();
  for (const q of quoted) {
    if ((latest.get(q.market) ?? '') < q.date) latest.set(q.market, q.date);
  }

  const out = new Map<number, QuoteAge>();
  for (const q of quoted) {
    const latestDate = latest.get(q.market)!;
    const olderThanPeers = q.date < latestDate;
    // Peers that all share one stale date look fresh to each other, so age applies too.
    const tooOld = now - q.pricedAt > MAX_AGE_MS[q.market];
    out.set(q.id, {
      assetId: q.id,
      market: q.market,
      quoteDate: q.date,
      latestDate,
      outdated: olderThanPeers || tooOld,
    });
  }
  return out;
}

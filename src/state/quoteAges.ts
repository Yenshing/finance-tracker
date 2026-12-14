import { createContext, useContext } from 'react';
import type { QuoteAge } from '../domain/quoteFreshness';

/** Quote ages for the assets on screen, keyed by asset id. */
export const QuoteAgesContext = createContext<Map<number, QuoteAge>>(new Map());

export function useQuoteAge(assetId: number | undefined): QuoteAge | undefined {
  const ages = useContext(QuoteAgesContext);
  return assetId === undefined ? undefined : ages.get(assetId);
}

/** "2026-12-11" → "12-11" */
export function shortDate(isoDate: string): string {
  return isoDate.slice(5);
}

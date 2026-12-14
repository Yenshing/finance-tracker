import { parseAmount, stringifyAmount } from './parseAmount';

/**
 * Add `delta` to a quantity field's text. An empty field counts as 0; the
 * result never goes below 0. Returns null when the current text cannot be
 * read as a number, so the caller leaves the field alone.
 */
export function stepQuantity(current: string, delta: number): string | null {
  const base = current.trim() === '' ? 0 : parseAmount(current);
  if (base === null) return null;
  // Round away float noise (0.1 + 0.2) at the same precision we display.
  const next = Math.max(0, Math.round((base + delta) * 1e8) / 1e8);
  return stringifyAmount(next);
}

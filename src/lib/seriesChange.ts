export interface SeriesChange {
  from: number;
  to: number;
  delta: number;
  /** null when the starting value is 0 (no meaningful percentage). */
  pct: number | null;
}

/**
 * Change of one series across the rows shown: first finite value → last
 * finite value. Rows without a value (gaps) are skipped. null when fewer than
 * two values are available.
 */
export function seriesChange(
  rows: ReadonlyArray<Record<string, unknown>>,
  key: string,
): SeriesChange | null {
  const values = rows
    .map((r) => r[key])
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (values.length < 2) return null;
  const from = values[0];
  const to = values[values.length - 1];
  const delta = to - from;
  return { from, to, delta, pct: from === 0 ? null : (delta / Math.abs(from)) * 100 };
}

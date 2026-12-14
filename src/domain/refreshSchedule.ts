/**
 * When should the app fetch quotes on its own?
 *
 * New closing prices appear at two moments a day: after the Taiwan close
 * (TWSE daily lists are complete around 14:30 Taipei) and after the US close
 * (16:00 New York). A refresh is due when one of those moments has passed
 * since the last successful refresh. Weekends and holidays only cost a
 * harmless extra fetch, so no exchange calendar is needed.
 */

/** Taipei has no daylight saving: 14:40 Taipei is 06:40 UTC. */
const TW_UPDATE_UTC_MIN = 6 * 60 + 40;
/** 16:30 New York, a little after the close. */
const US_UPDATE_NY_MIN = 16 * 60 + 30;
/** Crypto trades around the clock; never let a refresh get older than this. */
const MAX_AGE_MS = 12 * 3_600_000;
/** Don't retry a failed refresh more often than this. */
export const RETRY_AFTER_MS = 10 * 60_000;

const DAY_MS = 86_400_000;

function nyMinutes(ms: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return get('hour') * 60 + get('minute');
}

/** 16:30 New York on the UTC day of `dayStartUtc`, whichever offset (EST/EDT) applies. */
function usUpdateOn(dayStartUtc: number): number {
  for (const offsetH of [4, 5]) {
    const t = dayStartUtc + (US_UPDATE_NY_MIN + offsetH * 60) * 60_000;
    if (nyMinutes(t) === US_UPDATE_NY_MIN) return t;
  }
  return dayStartUtc + (US_UPDATE_NY_MIN + 5 * 60) * 60_000;
}

/** The most recent moment, at or before `now`, when new closing prices could have appeared. */
export function latestUpdatePoint(now: number): number {
  const today = Math.floor(now / DAY_MS) * DAY_MS;
  const candidates: number[] = [];
  for (const day of [today, today - DAY_MS, today - 2 * DAY_MS]) {
    candidates.push(day + TW_UPDATE_UTC_MIN * 60_000, usUpdateOn(day));
  }
  return Math.max(...candidates.filter((t) => t <= now));
}

export function isRefreshDue(
  lastOkAt: number | null,
  lastRunAt: number | null,
  now: number = Date.now(),
): boolean {
  if (lastRunAt !== null && now - lastRunAt < RETRY_AFTER_MS) return false;
  if (lastOkAt === null) return true;
  return lastOkAt < latestUpdatePoint(now) || now - lastOkAt > MAX_AGE_MS;
}

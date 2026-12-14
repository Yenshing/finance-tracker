import { describe, expect, it } from 'vitest';
import { isRefreshDue, latestUpdatePoint, RETRY_AFTER_MS } from '../src/domain/refreshSchedule';

const at = (iso: string) => Date.parse(iso);

describe('latestUpdatePoint', () => {
  it('is 14:40 Taipei once the Taiwan lists are out', () => {
    expect(latestUpdatePoint(at('2026-12-14T15:00:00+08:00'))).toBe(at('2026-12-14T14:40:00+08:00'));
  });

  it('is the US close (16:30 New York, EST) early in the Taipei morning', () => {
    // 16:30 EST on Dec 14 = 05:30 Taipei on Dec 15.
    expect(latestUpdatePoint(at('2026-12-15T09:00:00+08:00'))).toBe(at('2026-12-14T16:30:00-05:00'));
  });

  it('follows US daylight saving time', () => {
    expect(latestUpdatePoint(at('2026-07-15T09:00:00+08:00'))).toBe(at('2026-07-14T16:30:00-04:00'));
  });
});

describe('isRefreshDue', () => {
  const now = at('2026-12-14T15:00:00+08:00');

  it('is due with no successful refresh yet', () => {
    expect(isRefreshDue(null, null, now)).toBe(true);
  });

  it('is due when the Taiwan close came after the last good refresh', () => {
    expect(isRefreshDue(at('2026-12-14T10:00:00+08:00'), at('2026-12-14T10:00:00+08:00'), now)).toBe(true);
  });

  it('is not due right after a good refresh', () => {
    expect(isRefreshDue(at('2026-12-14T14:50:00+08:00'), at('2026-12-14T14:50:00+08:00'), now)).toBe(false);
  });

  it('waits before retrying a failed refresh', () => {
    const lastOk = at('2026-12-13T10:00:00+08:00');
    expect(isRefreshDue(lastOk, now - RETRY_AFTER_MS + 60_000, now)).toBe(false);
    expect(isRefreshDue(lastOk, now - RETRY_AFTER_MS - 60_000, now)).toBe(true);
  });
});

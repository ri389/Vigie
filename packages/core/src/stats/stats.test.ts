import { describe, expect, it } from 'vitest';
import { summarizeChecks, type CheckSample } from './aggregate';
import { HEALTH_THRESHOLDS, buildDailyHistory, classifyDay } from './history';
import { mean, percentile } from './percentile';
import { addUtcDays, startOfUtcDay, toUtcDayKey, windowStart } from './time';
import { formatUptime, sumCounts, uptimeRatio } from './uptime';

describe('percentile (nearest rank)', () => {
  it('returns null for an empty sample', () => {
    expect(percentile([], 95)).toBeNull();
  });

  it('returns the single value of a one-element sample', () => {
    expect(percentile([42], 95)).toBe(42);
  });

  it('computes p95 over 1..100 as 95', () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(values, 95)).toBe(95);
  });

  it('does not depend on input order and does not mutate it', () => {
    const values = [500, 100, 300, 200, 400];
    expect(percentile(values, 50)).toBe(300);
    expect(values).toEqual([500, 100, 300, 200, 400]);
  });

  it('returns the maximum for p100 and for small samples at p95', () => {
    expect(percentile([1, 2, 3], 100)).toBe(3);
    expect(percentile([10, 20, 30, 40, 1000], 95)).toBe(1000);
  });

  it('rejects out-of-range percentiles', () => {
    expect(() => percentile([1], 0)).toThrow(RangeError);
    expect(() => percentile([1], 101)).toThrow(RangeError);
  });
});

describe('mean', () => {
  it('averages values and returns null when empty', () => {
    expect(mean([100, 200, 300])).toBe(200);
    expect(mean([])).toBeNull();
  });
});

describe('uptimeRatio', () => {
  it('divides successful checks by total checks', () => {
    expect(uptimeRatio({ totalChecks: 2880, upChecks: 2877 })).toBeCloseTo(0.998958, 6);
  });

  it('returns null without data', () => {
    expect(uptimeRatio({ totalChecks: 0, upChecks: 0 })).toBeNull();
  });

  it('rejects inconsistent counts', () => {
    expect(() => uptimeRatio({ totalChecks: 1, upChecks: 2 })).toThrow(RangeError);
    expect(() => uptimeRatio({ totalChecks: -1, upChecks: 0 })).toThrow(RangeError);
    expect(() => uptimeRatio({ totalChecks: 1.5, upChecks: 1 })).toThrow(RangeError);
  });

  it('weights days by their number of checks when summed', () => {
    // A bad day with few checks must not count as much as a full good day.
    const total = sumCounts([
      { totalChecks: 1000, upChecks: 1000 },
      { totalChecks: 10, upChecks: 0 },
    ]);
    expect(total).toEqual({ totalChecks: 1010, upChecks: 1000 });
    expect(uptimeRatio(total)).toBeCloseTo(0.990099, 6);
  });
});

describe('formatUptime', () => {
  it('never rounds up to 100%', () => {
    expect(formatUptime(0.99996)).toBe('99,99\u00a0%');
    expect(formatUptime(0.999999)).toBe('99,99\u00a0%');
  });

  it('keeps exact values despite floating point noise', () => {
    expect(formatUptime(0.9999)).toBe('99,99\u00a0%');
    expect(formatUptime(0.5)).toBe('50,00\u00a0%');
    expect(formatUptime(0.123, 1)).toBe('12,3\u00a0%');
  });

  it('formats full availability and missing data', () => {
    expect(formatUptime(1)).toBe('100\u00a0%');
    expect(formatUptime(null)).toBe('—');
  });
});

describe('summarizeChecks', () => {
  it('counts checks and computes response time stats from successes only', () => {
    const samples: CheckSample[] = [
      { status: 'UP', responseTimeMs: 100 },
      { status: 'UP', responseTimeMs: 201 },
      { status: 'UP', responseTimeMs: 300 },
      { status: 'DOWN', responseTimeMs: 10_000 },
      { status: 'DOWN', responseTimeMs: null },
    ];
    expect(summarizeChecks(samples)).toEqual({
      totalChecks: 5,
      upChecks: 3,
      avgResponseMs: 200,
      p95ResponseMs: 300,
    });
  });

  it('returns null response times when nothing succeeded', () => {
    expect(summarizeChecks([{ status: 'DOWN', responseTimeMs: null }])).toEqual({
      totalChecks: 1,
      upChecks: 0,
      avgResponseMs: null,
      p95ResponseMs: null,
    });
  });

  it('handles an empty set', () => {
    expect(summarizeChecks([])).toEqual({
      totalChecks: 0,
      upChecks: 0,
      avgResponseMs: null,
      p95ResponseMs: null,
    });
  });
});

describe('time helpers', () => {
  it('normalizes to the UTC day regardless of the time of day', () => {
    const lateEvening = new Date('2026-03-10T23:59:59.999Z');
    expect(startOfUtcDay(lateEvening).toISOString()).toBe('2026-03-10T00:00:00.000Z');
    expect(toUtcDayKey(lateEvening)).toBe('2026-03-10');
  });

  it('adds days across month boundaries', () => {
    expect(toUtcDayKey(addUtcDays(new Date('2026-02-28T12:00:00Z'), 1))).toBe('2026-03-01');
  });

  it('computes rolling window starts', () => {
    const now = new Date('2026-03-31T12:00:00Z');
    expect(windowStart('24h', now).toISOString()).toBe('2026-03-30T12:00:00.000Z');
    expect(windowStart('7d', now).toISOString()).toBe('2026-03-24T12:00:00.000Z');
    expect(windowStart('30d', now).toISOString()).toBe('2026-03-01T12:00:00.000Z');
  });
});

describe('classifyDay', () => {
  it('maps uptime to a health level at the threshold boundaries', () => {
    expect(classifyDay(null)).toBe('NO_DATA');
    expect(classifyDay(1)).toBe('OPERATIONAL');
    expect(classifyDay(HEALTH_THRESHOLDS.operational)).toBe('OPERATIONAL');
    expect(classifyDay(0.99)).toBe('DEGRADED');
    expect(classifyDay(HEALTH_THRESHOLDS.degraded)).toBe('DEGRADED');
    expect(classifyDay(0.5)).toBe('OUTAGE');
  });
});

describe('buildDailyHistory', () => {
  const today = new Date('2026-04-10T15:30:00Z');

  it('returns exactly N days, oldest first, ending today', () => {
    const history = buildDailyHistory([], { days: 90, today });
    expect(history).toHaveLength(90);
    expect(history[0]?.day).toBe('2026-01-11');
    expect(history.at(-1)?.day).toBe('2026-04-10');
    expect(history.every((d) => d.health === 'NO_DATA' && d.uptime === null)).toBe(true);
  });

  it('places entries on their UTC day and merges duplicates', () => {
    const history = buildDailyHistory(
      [
        { day: new Date('2026-04-08T00:00:00Z'), totalChecks: 100, upChecks: 100 },
        // Stored aggregate for today plus live counts for the rest of today.
        { day: new Date('2026-04-10T00:00:00Z'), totalChecks: 50, upChecks: 50 },
        { day: new Date('2026-04-10T14:00:00Z'), totalChecks: 50, upChecks: 40 },
      ],
      { days: 3, today },
    );
    expect(history).toEqual([
      { day: '2026-04-08', uptime: 1, totalChecks: 100, upChecks: 100, health: 'OPERATIONAL' },
      { day: '2026-04-09', uptime: null, totalChecks: 0, upChecks: 0, health: 'NO_DATA' },
      { day: '2026-04-10', uptime: 0.9, totalChecks: 100, upChecks: 90, health: 'OUTAGE' },
    ]);
  });

  it('ignores entries outside the window', () => {
    const history = buildDailyHistory(
      [{ day: new Date('2025-01-01T00:00:00Z'), totalChecks: 10, upChecks: 0 }],
      { days: 7, today },
    );
    expect(history.every((d) => d.totalChecks === 0)).toBe(true);
  });

  it('rejects an invalid length', () => {
    expect(() => buildDailyHistory([], { days: 0, today })).toThrow(RangeError);
  });
});

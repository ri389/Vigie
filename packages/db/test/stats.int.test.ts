import { addUtcDays, summarizeChecks, type CheckSample } from '@vigie/core';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createDb } from '../src/client';
import {
  aggregateDay,
  aggregateRecentDays,
  getDailyHistory,
  getResponseTimeSeries,
  getWindowStats,
  purgeCheckResults,
} from '../src/stats';

const db = createDb({ connectionString: inject('databaseUrl'), maxConnections: 2 });

afterAll(() => db.$disconnect());
beforeEach(async () => {
  await db.$executeRawUnsafe('TRUNCATE "Monitor" CASCADE');
});

async function createMonitor(name = 'API') {
  return db.monitor.create({
    data: { name, url: 'https://example.com', intervalSeconds: 60, timeoutMs: 10_000 },
  });
}

interface Sample extends CheckSample {
  checkedAt: Date;
}

async function insertResults(monitorId: string, samples: readonly Sample[]) {
  await db.checkResult.createMany({
    data: samples.map((s) => ({
      monitorId,
      checkedAt: s.checkedAt,
      status: s.status,
      statusCode: s.status === 'UP' ? 200 : null,
      responseTimeMs: s.responseTimeMs,
    })),
  });
}

/** Deterministic pseudo-random samples spread over one UTC day. */
function randomDay(day: Date, count: number, seed: number): Sample[] {
  let state = seed;
  const random = () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
  return Array.from({ length: count }, (_, i) => {
    const up = random() > 0.1;
    return {
      checkedAt: new Date(day.getTime() + Math.floor((i * 86_400_000) / count)),
      status: up ? 'UP' : 'DOWN',
      responseTimeMs: up ? 50 + Math.floor(random() * 900) : random() > 0.5 ? 10_000 : null,
    } satisfies Sample;
  });
}

const DAY = new Date('2026-03-10T00:00:00Z');

describe('aggregateDay', () => {
  it('matches the reference implementation in @vigie/core', async () => {
    const monitor = await createMonitor();
    const samples = randomDay(DAY, 1_440, 7);
    await insertResults(monitor.id, samples);

    await aggregateDay(db, new Date('2026-03-10T15:00:00Z'));

    const stored = await db.dailyStat.findUniqueOrThrow({
      where: { monitorId_day: { monitorId: monitor.id, day: DAY } },
    });
    const expected = summarizeChecks(samples);
    expect(stored).toMatchObject(expected);
  });

  it('only counts results of that UTC day', async () => {
    const monitor = await createMonitor();
    await insertResults(monitor.id, [
      { checkedAt: new Date('2026-03-09T23:59:59.999Z'), status: 'DOWN', responseTimeMs: null },
      { checkedAt: new Date('2026-03-10T00:00:00.000Z'), status: 'UP', responseTimeMs: 100 },
      { checkedAt: new Date('2026-03-10T23:59:59.999Z'), status: 'UP', responseTimeMs: 300 },
      { checkedAt: new Date('2026-03-11T00:00:00.000Z'), status: 'DOWN', responseTimeMs: null },
    ]);

    await aggregateDay(db, DAY);

    expect(
      await db.dailyStat.findMany({
        select: { day: true, totalChecks: true, upChecks: true, avgResponseMs: true },
      }),
    ).toEqual([{ day: DAY, totalChecks: 2, upChecks: 2, avgResponseMs: 200 }]);
  });

  it('is idempotent and picks up late results', async () => {
    const monitor = await createMonitor();
    await insertResults(monitor.id, randomDay(DAY, 100, 3));
    await aggregateDay(db, DAY);
    await insertResults(monitor.id, [
      { checkedAt: new Date('2026-03-10T12:00:00Z'), status: 'DOWN', responseTimeMs: null },
    ]);
    await aggregateDay(db, DAY);

    const rows = await db.dailyStat.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.totalChecks).toBe(101);
  });

  it('aggregates several monitors and recent days', async () => {
    const [a, b] = [await createMonitor('A'), await createMonitor('B')];
    const now = new Date('2026-03-12T08:00:00Z');
    await insertResults(a.id, randomDay(addUtcDays(DAY, 0), 10, 1));
    await insertResults(a.id, randomDay(addUtcDays(DAY, 1), 10, 2));
    await insertResults(b.id, randomDay(addUtcDays(DAY, 1), 10, 3));
    // Today: must not be aggregated.
    await insertResults(a.id, [{ checkedAt: now, status: 'UP', responseTimeMs: 10 }]);

    await aggregateRecentDays(db, now, 3);

    expect(await db.dailyStat.count()).toBe(3);
    expect(await db.dailyStat.count({ where: { day: new Date('2026-03-12') } })).toBe(0);
  });
});

describe('purgeCheckResults', () => {
  it('deletes results older than the retention period, in batches', async () => {
    const monitor = await createMonitor();
    const now = new Date('2026-04-30T10:00:00Z');
    // Cutoff with 30 days of retention: 2026-03-31T00:00Z.
    await insertResults(monitor.id, [
      ...randomDay(new Date('2026-03-29T00:00:00Z'), 15, 1),
      ...randomDay(new Date('2026-03-30T00:00:00Z'), 10, 2),
      ...randomDay(new Date('2026-03-31T00:00:00Z'), 7, 3),
    ]);

    const deleted = await purgeCheckResults(db, { now, retentionDays: 30, batchSize: 4 });

    expect(deleted).toBe(25);
    expect(await db.checkResult.count()).toBe(7);
  });

  it('does nothing when there is nothing to purge', async () => {
    expect(await purgeCheckResults(db, { now: new Date(), retentionDays: 30 })).toBe(0);
  });
});

describe('getWindowStats', () => {
  it('computes uptime and response times per rolling window', async () => {
    const monitor = await createMonitor();
    const idle = await createMonitor('Idle');
    const now = new Date('2026-04-30T12:00:00Z');
    const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
    await insertResults(monitor.id, [
      { checkedAt: hoursAgo(1), status: 'UP', responseTimeMs: 100 },
      { checkedAt: hoursAgo(2), status: 'DOWN', responseTimeMs: null },
      { checkedAt: hoursAgo(48), status: 'UP', responseTimeMs: 300 },
      { checkedAt: hoursAgo(24 * 20), status: 'DOWN', responseTimeMs: 10_000 },
      { checkedAt: hoursAgo(24 * 40), status: 'UP', responseTimeMs: 999 },
    ]);

    const stats = await getWindowStats(db, [monitor.id, idle.id], now);

    expect(stats.get(monitor.id)).toEqual({
      '24h': { totalChecks: 2, upChecks: 1, avgResponseMs: 100, p95ResponseMs: 100 },
      '7d': { totalChecks: 3, upChecks: 2, avgResponseMs: 200, p95ResponseMs: 300 },
      '30d': { totalChecks: 4, upChecks: 2, avgResponseMs: 200, p95ResponseMs: 300 },
    });
    expect(stats.get(idle.id)?.['30d']).toEqual({
      totalChecks: 0,
      upChecks: 0,
      avgResponseMs: null,
      p95ResponseMs: null,
    });
  });

  it('returns an empty map for no monitors', async () => {
    expect((await getWindowStats(db, [], new Date())).size).toBe(0);
  });
});

describe('getDailyHistory', () => {
  const now = new Date('2026-03-12T08:00:00Z');
  const yesterdayResults = [
    { checkedAt: new Date('2026-03-11T10:00:00Z'), status: 'UP', responseTimeMs: 10 },
    { checkedAt: new Date('2026-03-11T11:00:00Z'), status: 'UP', responseTimeMs: 10 },
  ] as const;

  it('uses aggregates for past days and raw results for today', async () => {
    const monitor = await createMonitor();
    await db.dailyStat.create({
      data: { monitorId: monitor.id, day: new Date('2026-03-10'), totalChecks: 100, upChecks: 90 },
    });
    await insertResults(monitor.id, [
      { checkedAt: new Date('2026-03-12T07:00:00Z'), status: 'DOWN', responseTimeMs: null },
      // Outside the window: ignored.
      { checkedAt: new Date('2026-03-12T09:00:00Z'), status: 'UP', responseTimeMs: 10 },
    ]);

    const history = (await getDailyHistory(db, [monitor.id], { now, days: 4 })).get(monitor.id);

    expect(history).toEqual([
      { day: '2026-03-09', uptime: null, totalChecks: 0, upChecks: 0, health: 'NO_DATA' },
      { day: '2026-03-10', uptime: 0.9, totalChecks: 100, upChecks: 90, health: 'OUTAGE' },
      { day: '2026-03-11', uptime: null, totalChecks: 0, upChecks: 0, health: 'NO_DATA' },
      { day: '2026-03-12', uptime: 0, totalChecks: 1, upChecks: 0, health: 'OUTAGE' },
    ]);
  });

  it('uses raw results for yesterday until it is aggregated', async () => {
    const monitor = await createMonitor();
    await insertResults(monitor.id, [...yesterdayResults]);

    const history = (await getDailyHistory(db, [monitor.id], { now, days: 2 })).get(monitor.id);

    expect(history?.[0]).toMatchObject({ day: '2026-03-11', totalChecks: 2, upChecks: 2 });
  });

  it('uses the aggregate for yesterday once it exists, without double counting', async () => {
    const monitor = await createMonitor();
    await insertResults(monitor.id, [...yesterdayResults]);
    await aggregateDay(db, new Date('2026-03-11T00:00:00Z'));

    const history = (await getDailyHistory(db, [monitor.id], { now, days: 2 })).get(monitor.id);

    expect(history?.[0]).toMatchObject({ day: '2026-03-11', totalChecks: 2, upChecks: 2 });
  });
});

describe('getResponseTimeSeries', () => {
  it('groups results into fixed buckets', async () => {
    const monitor = await createMonitor();
    await insertResults(monitor.id, [
      { checkedAt: new Date('2026-03-10T10:01:00Z'), status: 'UP', responseTimeMs: 100 },
      { checkedAt: new Date('2026-03-10T10:14:00Z'), status: 'UP', responseTimeMs: 300 },
      { checkedAt: new Date('2026-03-10T10:16:00Z'), status: 'DOWN', responseTimeMs: null },
    ]);

    const series = await getResponseTimeSeries(db, monitor.id, {
      from: new Date('2026-03-10T10:00:00Z'),
      to: new Date('2026-03-10T11:00:00Z'),
      bucketMinutes: 15,
    });

    expect(series).toEqual([
      {
        bucketStart: new Date('2026-03-10T10:00:00Z'),
        avgResponseMs: 200,
        p95ResponseMs: 300,
        totalChecks: 2,
        upChecks: 2,
      },
      {
        bucketStart: new Date('2026-03-10T10:15:00Z'),
        avgResponseMs: null,
        p95ResponseMs: null,
        totalChecks: 1,
        upChecks: 0,
      },
    ]);
  });
});

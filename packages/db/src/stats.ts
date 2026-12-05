/**
 * Statistics queries. Aggregations run in PostgreSQL so they never load raw
 * results into memory. They implement the rules defined in @vigie/core
 * (summarizeChecks): response times from successful checks only, p95 with the
 * nearest-rank method (`percentile_disc`), integer-rounded mean. Integration
 * tests check that both implementations agree.
 */
import {
  STATS_WINDOWS,
  addUtcDays,
  buildDailyHistory,
  startOfUtcDay,
  type DailyCounts,
  type HistoryDay,
  type StatsWindow,
} from '@vigie/core';
import type { Db } from './client';
import { Prisma } from './generated/prisma/client';

/** Upserts the DailyStat rows of every monitor for one UTC day. Idempotent. */
export async function aggregateDay(db: Db, day: Date): Promise<number> {
  const start = startOfUtcDay(day);
  const end = addUtcDays(start, 1);
  return db.$executeRaw`
    INSERT INTO "DailyStat" ("monitorId", "day", "totalChecks", "upChecks", "avgResponseMs", "p95ResponseMs")
    SELECT
      "monitorId",
      ${start}::date,
      count(*)::int,
      count(*) FILTER (WHERE "status" = 'UP')::int,
      round(avg("responseTimeMs") FILTER (WHERE "status" = 'UP'))::int,
      percentile_disc(0.95) WITHIN GROUP (ORDER BY "responseTimeMs")
        FILTER (WHERE "status" = 'UP' AND "responseTimeMs" IS NOT NULL)
    FROM "CheckResult"
    WHERE "checkedAt" >= ${start} AND "checkedAt" < ${end}
    GROUP BY "monitorId"
    ON CONFLICT ("monitorId", "day") DO UPDATE SET
      "totalChecks" = EXCLUDED."totalChecks",
      "upChecks" = EXCLUDED."upChecks",
      "avgResponseMs" = EXCLUDED."avgResponseMs",
      "p95ResponseMs" = EXCLUDED."p95ResponseMs"`;
}

/**
 * Aggregates the `days` complete days before `now` (yesterday first). Re-running
 * is harmless, which makes it safe to call at startup to catch up after downtime.
 */
export async function aggregateRecentDays(db: Db, now: Date, days: number): Promise<number> {
  const today = startOfUtcDay(now);
  let rows = 0;
  for (let offset = 1; offset <= days; offset += 1) {
    rows += await aggregateDay(db, addUtcDays(today, -offset));
  }
  return rows;
}

/**
 * Deletes raw results older than the retention period, in batches to keep
 * transactions short and avoid long locks. Returns the number of deleted rows.
 * The cutoff is a day boundary: complete days are kept until they are purged.
 */
export async function purgeCheckResults(
  db: Db,
  options: { now: Date; retentionDays: number; batchSize?: number },
): Promise<number> {
  const cutoff = addUtcDays(startOfUtcDay(options.now), -options.retentionDays);
  const batchSize = options.batchSize ?? 10_000;
  let total = 0;
  for (;;) {
    const deleted = await db.$executeRaw`
      DELETE FROM "CheckResult"
      WHERE "id" IN (
        SELECT "id" FROM "CheckResult" WHERE "checkedAt" < ${cutoff} LIMIT ${batchSize}
      )`;
    total += deleted;
    if (deleted < batchSize) return total;
  }
}

export interface WindowStats {
  totalChecks: number;
  upChecks: number;
  avgResponseMs: number | null;
  p95ResponseMs: number | null;
}

export type MonitorWindowStats = Record<StatsWindow, WindowStats>;

const EMPTY_WINDOW: WindowStats = {
  totalChecks: 0,
  upChecks: 0,
  avgResponseMs: null,
  p95ResponseMs: null,
};

interface WindowStatsRow {
  monitorId: string;
  total24h: number;
  up24h: number;
  avg24h: number | null;
  p9524h: number | null;
  total7d: number;
  up7d: number;
  avg7d: number | null;
  p957d: number | null;
  total30d: number;
  up30d: number;
  avg30d: number | null;
  p9530d: number | null;
}

/**
 * Uptime and response times over the last 24 h, 7 days and 30 days, from raw
 * results, for several monitors in one query.
 */
export async function getWindowStats(
  db: Db,
  monitorIds: readonly string[],
  now: Date,
): Promise<Map<string, MonitorWindowStats>> {
  const result = new Map<string, MonitorWindowStats>();
  for (const id of monitorIds) {
    result.set(id, { '24h': EMPTY_WINDOW, '7d': EMPTY_WINDOW, '30d': EMPTY_WINDOW });
  }
  if (monitorIds.length === 0) return result;

  const since = (window: StatsWindow) => new Date(now.getTime() - STATS_WINDOWS[window]);
  const [s24h, s7d, s30d] = [since('24h'), since('7d'), since('30d')];

  // One block per window: counts, mean and p95 of successful checks.
  const windowColumns = (from: Date, suffix: string) => Prisma.sql`
    count(*) FILTER (WHERE "checkedAt" >= ${from})::int AS ${Prisma.raw(`"total${suffix}"`)},
    count(*) FILTER (WHERE "checkedAt" >= ${from} AND "status" = 'UP')::int AS ${Prisma.raw(`"up${suffix}"`)},
    round(avg("responseTimeMs") FILTER (WHERE "checkedAt" >= ${from} AND "status" = 'UP'))::int AS ${Prisma.raw(`"avg${suffix}"`)},
    percentile_disc(0.95) WITHIN GROUP (ORDER BY "responseTimeMs")
      FILTER (WHERE "checkedAt" >= ${from} AND "status" = 'UP' AND "responseTimeMs" IS NOT NULL)
      AS ${Prisma.raw(`"p95${suffix}"`)}`;

  const rows = await db.$queryRaw<WindowStatsRow[]>`
    SELECT
      "monitorId",
      ${windowColumns(s24h, '24h')},
      ${windowColumns(s7d, '7d')},
      ${windowColumns(s30d, '30d')}
    FROM "CheckResult"
    WHERE "monitorId" IN (${Prisma.join(monitorIds)})
      AND "checkedAt" >= ${s30d} AND "checkedAt" <= ${now}
    GROUP BY "monitorId"`;

  for (const row of rows) {
    result.set(row.monitorId, {
      '24h': {
        totalChecks: row.total24h,
        upChecks: row.up24h,
        avgResponseMs: row.avg24h,
        p95ResponseMs: row.p9524h,
      },
      '7d': {
        totalChecks: row.total7d,
        upChecks: row.up7d,
        avgResponseMs: row.avg7d,
        p95ResponseMs: row.p957d,
      },
      '30d': {
        totalChecks: row.total30d,
        upChecks: row.up30d,
        avgResponseMs: row.avg30d,
        p95ResponseMs: row.p9530d,
      },
    });
  }
  return result;
}

interface DayCountsRow {
  monitorId: string;
  day: Date;
  totalChecks: number;
  upChecks: number;
}

/**
 * Daily history for the status page bar, oldest first, `days` entries per monitor.
 *
 * Past days come from DailyStat, today from raw results (it is not complete).
 * Yesterday uses its aggregate when it exists (computed after midnight, so
 * complete) and raw results otherwise (before the 00:10 aggregation run). Each
 * day comes from exactly one source, so nothing is counted twice.
 */
export async function getDailyHistory(
  db: Db,
  monitorIds: readonly string[],
  options: { now: Date; days: number },
): Promise<Map<string, HistoryDay[]>> {
  const today = startOfUtcDay(options.now);
  const firstDay = addUtcDays(today, -(options.days - 1));
  const liveFrom = addUtcDays(today, -1);

  const entries = new Map<string, DailyCounts[]>(monitorIds.map((id) => [id, []]));
  if (monitorIds.length > 0) {
    const [stored, live] = await Promise.all([
      db.dailyStat.findMany({
        where: { monitorId: { in: [...monitorIds] }, day: { gte: firstDay, lt: today } },
        select: { monitorId: true, day: true, totalChecks: true, upChecks: true },
      }),
      db.$queryRaw<DayCountsRow[]>`
        SELECT
          "monitorId",
          -- checkedAt is stored as UTC without time zone: truncating gives the UTC day.
          date_trunc('day', "checkedAt") AS "day",
          count(*)::int AS "totalChecks",
          count(*) FILTER (WHERE "status" = 'UP')::int AS "upChecks"
        FROM "CheckResult"
        WHERE "monitorId" IN (${Prisma.join(monitorIds)})
          AND "checkedAt" >= ${liveFrom} AND "checkedAt" <= ${options.now}
        GROUP BY 1, 2`,
    ]);
    const aggregated = new Set(stored.map((row) => `${row.monitorId}/${row.day.toISOString()}`));
    for (const row of stored) {
      entries.get(row.monitorId)?.push(row);
    }
    for (const row of live) {
      if (!aggregated.has(`${row.monitorId}/${row.day.toISOString()}`)) {
        entries.get(row.monitorId)?.push(row);
      }
    }
  }

  const result = new Map<string, HistoryDay[]>();
  for (const [monitorId, list] of entries) {
    result.set(monitorId, buildDailyHistory(list, { days: options.days, today: options.now }));
  }
  return result;
}

export interface ResponseTimePoint {
  bucketStart: Date;
  avgResponseMs: number | null;
  p95ResponseMs: number | null;
  totalChecks: number;
  upChecks: number;
}

/** Response time series for the admin charts, in fixed-size time buckets. */
export async function getResponseTimeSeries(
  db: Db,
  monitorId: string,
  options: { from: Date; to: Date; bucketMinutes: number },
): Promise<ResponseTimePoint[]> {
  const bucket = `${String(Math.max(1, Math.floor(options.bucketMinutes)))} minutes`;
  return db.$queryRaw<ResponseTimePoint[]>`
    SELECT
      date_bin(${bucket}::interval, "checkedAt", TIMESTAMP '2000-01-01') AS "bucketStart",
      round(avg("responseTimeMs") FILTER (WHERE "status" = 'UP'))::int AS "avgResponseMs",
      percentile_disc(0.95) WITHIN GROUP (ORDER BY "responseTimeMs")
        FILTER (WHERE "status" = 'UP' AND "responseTimeMs" IS NOT NULL) AS "p95ResponseMs",
      count(*)::int AS "totalChecks",
      count(*) FILTER (WHERE "status" = 'UP')::int AS "upChecks"
    FROM "CheckResult"
    WHERE "monitorId" = ${monitorId}
      AND "checkedAt" >= ${options.from} AND "checkedAt" < ${options.to}
    GROUP BY 1
    ORDER BY 1`;
}

import { addUtcDays, startOfUtcDay, toUtcDayKey } from './time';
import { uptimeRatio, type CheckCounts } from './uptime';

export type DayHealth = 'NO_DATA' | 'OPERATIONAL' | 'DEGRADED' | 'OUTAGE';

export interface DailyCounts extends CheckCounts {
  /** Any instant within the UTC day; normalized internally. */
  day: Date;
}

export interface HistoryDay {
  /** YYYY-MM-DD, UTC. */
  day: string;
  uptime: number | null;
  totalChecks: number;
  upChecks: number;
  health: DayHealth;
}

/**
 * Thresholds used to color the status page history bar.
 * One failed check out of 2,880 (30 s interval) is 99.97%: still operational.
 */
export const HEALTH_THRESHOLDS = {
  operational: 0.995,
  degraded: 0.95,
} as const;

export function classifyDay(uptime: number | null): DayHealth {
  if (uptime === null) return 'NO_DATA';
  if (uptime >= HEALTH_THRESHOLDS.operational) return 'OPERATIONAL';
  if (uptime >= HEALTH_THRESHOLDS.degraded) return 'DEGRADED';
  return 'OUTAGE';
}

/**
 * Builds a fixed-length daily history ending today (inclusive), oldest first.
 * Days without data are returned as NO_DATA so the bar always has `days` entries.
 * Several entries for the same day (for example stored aggregates plus today's
 * live counts) are added together.
 */
export function buildDailyHistory(
  entries: Iterable<DailyCounts>,
  options: { days: number; today: Date },
): HistoryDay[] {
  if (!Number.isInteger(options.days) || options.days < 1) {
    throw new RangeError(`days must be a positive integer, got ${String(options.days)}`);
  }

  const byDay = new Map<string, CheckCounts>();
  for (const entry of entries) {
    const key = toUtcDayKey(entry.day);
    const current = byDay.get(key) ?? { totalChecks: 0, upChecks: 0 };
    byDay.set(key, {
      totalChecks: current.totalChecks + entry.totalChecks,
      upChecks: current.upChecks + entry.upChecks,
    });
  }

  const firstDay = addUtcDays(startOfUtcDay(options.today), -(options.days - 1));
  const history: HistoryDay[] = [];
  for (let i = 0; i < options.days; i += 1) {
    const key = toUtcDayKey(addUtcDays(firstDay, i));
    const counts = byDay.get(key) ?? { totalChecks: 0, upChecks: 0 };
    const uptime = uptimeRatio(counts);
    history.push({
      day: key,
      uptime,
      totalChecks: counts.totalChecks,
      upChecks: counts.upChecks,
      health: classifyDay(uptime),
    });
  }
  return history;
}

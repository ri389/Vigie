const DAY_MS = 86_400_000;

/** Midnight UTC of the day containing `date`. All daily statistics use UTC days. */
export function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

/** ISO date (YYYY-MM-DD) of the UTC day containing `date`. */
export function toUtcDayKey(date: Date): string {
  return startOfUtcDay(date).toISOString().slice(0, 10);
}

export const STATS_WINDOWS = {
  '24h': DAY_MS,
  '7d': 7 * DAY_MS,
  '30d': 30 * DAY_MS,
} as const;

export type StatsWindow = keyof typeof STATS_WINDOWS;

/** Start of a rolling window ending at `now`. */
export function windowStart(window: StatsWindow, now: Date): Date {
  return new Date(now.getTime() - STATS_WINDOWS[window]);
}

import type { CheckStatus } from '../types';
import { mean, percentile } from './percentile';
import type { CheckCounts } from './uptime';

/** Minimal view of a check result needed to compute statistics. */
export interface CheckSample {
  status: CheckStatus;
  responseTimeMs: number | null;
}

export interface CheckSummary extends CheckCounts {
  /** Rounded to the millisecond. Null when there is no successful check. */
  avgResponseMs: number | null;
  p95ResponseMs: number | null;
}

/**
 * Summarizes a set of checks (a day, or a rolling window).
 *
 * Response times only include successful checks: a timeout's duration is the
 * configured timeout, not a measurement of the service, and would distort both
 * the mean and the p95.
 */
export function summarizeChecks(samples: Iterable<CheckSample>): CheckSummary {
  let totalChecks = 0;
  let upChecks = 0;
  const responseTimes: number[] = [];

  for (const sample of samples) {
    totalChecks += 1;
    if (sample.status === 'UP') {
      upChecks += 1;
      if (sample.responseTimeMs !== null) {
        responseTimes.push(sample.responseTimeMs);
      }
    }
  }

  const avg = mean(responseTimes);
  return {
    totalChecks,
    upChecks,
    avgResponseMs: avg === null ? null : Math.round(avg),
    p95ResponseMs: percentile(responseTimes, 95),
  };
}

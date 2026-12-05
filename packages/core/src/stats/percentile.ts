/**
 * Percentile using the nearest-rank method: the smallest value such that at least
 * p% of the samples are less than or equal to it. Always returns an observed value
 * (never an interpolation), which is what "p95 response time" usually means.
 *
 * Returns null for an empty sample.
 */
export function percentile(values: readonly number[], p: number): number | null {
  if (!(p > 0 && p <= 100)) {
    throw new RangeError(`Percentile must be in (0, 100], got ${String(p)}`);
  }
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[rank - 1] ?? null;
}

/** Arithmetic mean, or null for an empty sample. */
export function mean(values: readonly number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  let sum = 0;
  for (const value of values) {
    sum += value;
  }
  return sum / values.length;
}

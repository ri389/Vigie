/** Check counts over a period. Uptime is defined per check (see docs/decisions.md, ADR-004). */
export interface CheckCounts {
  totalChecks: number;
  upChecks: number;
}

function assertValidCounts({ totalChecks, upChecks }: CheckCounts): void {
  if (
    !Number.isInteger(totalChecks) ||
    !Number.isInteger(upChecks) ||
    totalChecks < 0 ||
    upChecks < 0 ||
    upChecks > totalChecks
  ) {
    throw new RangeError(`Invalid check counts: ${String(upChecks)}/${String(totalChecks)}`);
  }
}

/** Ratio of successful checks in [0, 1], or null when there is no data. */
export function uptimeRatio(counts: CheckCounts): number | null {
  assertValidCounts(counts);
  return counts.totalChecks === 0 ? null : counts.upChecks / counts.totalChecks;
}

/** Adds up counts, for example daily aggregates over 30 days. */
export function sumCounts(counts: Iterable<CheckCounts>): CheckCounts {
  let totalChecks = 0;
  let upChecks = 0;
  for (const entry of counts) {
    assertValidCounts(entry);
    totalChecks += entry.totalChecks;
    upChecks += entry.upChecks;
  }
  return { totalChecks, upChecks };
}

const NBSP = '\u00a0';

/**
 * Formats a ratio as a percentage in French notation, rounding DOWN so
 * availability is never overstated: 99.996% displays as "99,99 %", not
 * "100,00 %". Exactly 100% displays as "100 %". The space is non-breaking.
 */
export function formatUptime(ratio: number | null, fractionDigits = 2): string {
  if (ratio === null) {
    return '—';
  }
  if (ratio >= 1) {
    return `100${NBSP}%`;
  }
  const factor = 10 ** fractionDigits;
  // Multiply in two steps and nudge by a tiny epsilon so binary rounding errors
  // (e.g. 0.9999 * 10000 = 9998.999...) do not drop a correct digit.
  const floored = Math.floor(ratio * 100 * factor + 1e-9) / factor;
  return `${floored.toFixed(fractionDigits).replace('.', ',')}${NBSP}%`;
}

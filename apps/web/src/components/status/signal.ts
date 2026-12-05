import type { DayHealth } from '@vigie/core';
import type { OverallState, ServiceState } from '@/lib/status-view';

/** Tailwind background class for each state. Kept in one place so colors stay consistent. */
export const SERVICE_SIGNAL: Record<ServiceState, string> = {
  operational: 'bg-up',
  down: 'bg-down',
  pending: 'bg-idle',
  paused: 'bg-idle',
};

export const DAY_SIGNAL: Record<DayHealth, string> = {
  OPERATIONAL: 'bg-up',
  DEGRADED: 'bg-warn',
  OUTAGE: 'bg-down',
  NO_DATA: 'bg-idle',
};

export const OVERALL_SIGNAL: Record<OverallState, string> = {
  operational: 'bg-up',
  'partial-outage': 'bg-down',
  'major-outage': 'bg-down',
  pending: 'bg-idle',
  empty: 'bg-idle',
};

import {
  ERROR_KIND_LABELS,
  sumCounts,
  uptimeRatio,
  type ErrorKind,
  type HistoryDay,
  type MonitorStatus,
} from '@vigie/core';

export type ServiceState = 'operational' | 'down' | 'pending' | 'paused';

export type OverallState = 'operational' | 'partial-outage' | 'major-outage' | 'pending' | 'empty';

export interface WindowSummary {
  uptime: number | null;
  avgResponseMs: number | null;
  p95ResponseMs: number | null;
}

export interface ServiceView {
  id: string;
  name: string;
  state: ServiceState;
  lastCheckedAt: Date | null;
  uptime90d: number | null;
  history: HistoryDay[];
  windows: { '24h': WindowSummary; '7d': WindowSummary; '30d': WindowSummary };
}

export interface IncidentView {
  id: string;
  serviceName: string;
  startedAt: Date;
  resolvedAt: Date | null;
  durationMs: number;
  cause: string | null;
}

export interface StatusPageView {
  title: string;
  description: string | null;
  overall: { state: OverallState; headline: string };
  services: ServiceView[];
  incidents: IncidentView[];
  generatedAt: Date;
}

export function toServiceState(status: MonitorStatus): ServiceState {
  switch (status) {
    case 'UP':
      return 'operational';
    case 'DOWN':
      return 'down';
    case 'PENDING':
      return 'pending';
    case 'PAUSED':
      return 'paused';
  }
}

export function serviceStateLabel(state: ServiceState): string {
  switch (state) {
    case 'operational':
      return 'Operational';
    case 'down':
      return 'Down';
    case 'pending':
      return 'Waiting for first checks';
    case 'paused':
      return 'Monitoring paused';
  }
}

/** Uptime over the whole history, weighted by number of checks (never an average of days). */
export function historyUptime(history: readonly HistoryDay[]): number | null {
  return uptimeRatio(sumCounts(history));
}

/**
 * The sentence at the top of the page. It names the failing service when only
 * one is down, because that is what a visitor came to find out.
 */
export function summarizeOverall(
  services: readonly Pick<ServiceView, 'name' | 'state'>[],
): StatusPageView['overall'] {
  const active = services.filter((s) => s.state !== 'paused');
  if (active.length === 0) {
    return { state: 'empty', headline: 'No services are being monitored.' };
  }
  const down = active.filter((s) => s.state === 'down');
  if (down.length === 0) {
    return active.every((s) => s.state === 'pending')
      ? { state: 'pending', headline: 'Monitoring is starting.' }
      : { state: 'operational', headline: 'All services are running.' };
  }
  if (down.length === active.length) {
    return {
      state: 'major-outage',
      headline:
        active.length === 1
          ? `${down[0]?.name ?? 'The service'} is down.`
          : 'All services are down.',
    };
  }
  return {
    state: 'partial-outage',
    headline:
      down.length === 1
        ? `${down[0]?.name ?? 'One service'} is down.`
        : `${String(down.length)} services are down.`,
  };
}

export function incidentCause(errorKind: ErrorKind | null): string | null {
  return errorKind ? ERROR_KIND_LABELS[errorKind] : null;
}

/** Groups incidents by UTC day, newest first (input must already be sorted newest first). */
export function groupIncidentsByDay(
  incidents: readonly IncidentView[],
): [string, IncidentView[]][] {
  const groups = new Map<string, IncidentView[]>();
  for (const incident of incidents) {
    const key = incident.startedAt.toISOString().slice(0, 10);
    const group = groups.get(key);
    if (group) group.push(incident);
    else groups.set(key, [incident]);
  }
  return [...groups.entries()];
}

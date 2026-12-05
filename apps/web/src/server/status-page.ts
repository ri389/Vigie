import 'server-only';
import { uptimeRatio } from '@vigie/core';
import { getDailyHistory, getWindowStats, type WindowStats } from '@vigie/db';
import {
  historyUptime,
  incidentCause,
  summarizeOverall,
  toServiceState,
  type ServiceView,
  type StatusPageView,
  type WindowSummary,
} from '@/lib/status-view';
import { getDb } from './db';

export const HISTORY_DAYS = 90;
/** Resolved incidents older than this are not listed; open ones always are. */
export const INCIDENT_LOOKBACK_DAYS = 14;

function summarizeWindow(stats: WindowStats): WindowSummary {
  return {
    uptime: uptimeRatio(stats),
    avgResponseMs: stats.avgResponseMs,
    p95ResponseMs: stats.p95ResponseMs,
  };
}

/** Everything the public status page needs, in four queries. Null for an unknown slug. */
export async function loadStatusPage(
  slug: string,
  now = new Date(),
): Promise<StatusPageView | null> {
  const db = getDb();
  const page = await db.statusPage.findUnique({
    where: { slug },
    select: {
      title: true,
      description: true,
      monitors: {
        orderBy: { position: 'asc' },
        select: {
          displayName: true,
          monitor: { select: { id: true, name: true, status: true, lastCheckedAt: true } },
        },
      },
    },
  });
  if (!page) return null;

  const monitorIds = page.monitors.map((entry) => entry.monitor.id);
  const names = new Map(
    page.monitors.map((entry) => [entry.monitor.id, entry.displayName ?? entry.monitor.name]),
  );
  const incidentsSince = new Date(now.getTime() - INCIDENT_LOOKBACK_DAYS * 86_400_000);

  const [histories, windows, incidents] = await Promise.all([
    getDailyHistory(db, monitorIds, { now, days: HISTORY_DAYS }),
    getWindowStats(db, monitorIds, now),
    db.incident.findMany({
      where: {
        monitorId: { in: monitorIds },
        // Incidents closed by pausing the monitor are not outages a visitor needs to see.
        OR: [
          { resolvedAt: null },
          { startedAt: { gte: incidentsSince }, resolutionReason: 'RECOVERED' },
        ],
      },
      orderBy: { startedAt: 'desc' },
      take: 50,
      select: {
        id: true,
        monitorId: true,
        startedAt: true,
        resolvedAt: true,
        errorKind: true,
      },
    }),
  ]);

  const services: ServiceView[] = page.monitors.map(({ monitor }) => {
    const history = histories.get(monitor.id) ?? [];
    const stats = windows.get(monitor.id);
    return {
      id: monitor.id,
      name: names.get(monitor.id) ?? monitor.name,
      state: toServiceState(monitor.status),
      lastCheckedAt: monitor.lastCheckedAt,
      uptime90d: historyUptime(history),
      history,
      windows: {
        '24h': stats ? summarizeWindow(stats['24h']) : summarizeWindow(EMPTY),
        '7d': stats ? summarizeWindow(stats['7d']) : summarizeWindow(EMPTY),
        '30d': stats ? summarizeWindow(stats['30d']) : summarizeWindow(EMPTY),
      },
    };
  });

  return {
    title: page.title,
    description: page.description,
    overall: summarizeOverall(services),
    services,
    incidents: incidents.map((incident) => ({
      id: incident.id,
      serviceName: names.get(incident.monitorId) ?? 'Unknown service',
      startedAt: incident.startedAt,
      resolvedAt: incident.resolvedAt,
      durationMs: (incident.resolvedAt ?? now).getTime() - incident.startedAt.getTime(),
      cause: incidentCause(incident.errorKind),
    })),
    generatedAt: now,
  };
}

const EMPTY: WindowStats = {
  totalChecks: 0,
  upChecks: 0,
  avgResponseMs: null,
  p95ResponseMs: null,
};

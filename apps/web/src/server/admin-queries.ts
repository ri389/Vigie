import 'server-only';
import { getResponseTimeSeries, getWindowStats } from '@vigie/db';
import { getDb } from './db';

export async function listMonitors(now = new Date()) {
  const db = getDb();
  const monitors = await db.monitor.findMany({
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      url: true,
      status: true,
      intervalSeconds: true,
      lastCheckedAt: true,
    },
  });
  const stats = await getWindowStats(
    db,
    monitors.map((m) => m.id),
    now,
  );
  return monitors.map((monitor) => ({ ...monitor, stats: stats.get(monitor.id) }));
}

export const CHART_RANGES = {
  '24h': { label: '24 dernières heures', ms: 86_400_000, bucketMinutes: 15, xTicks: 6 },
  '7d': { label: '7 derniers jours', ms: 7 * 86_400_000, bucketMinutes: 120, xTicks: 7 },
  '30d': { label: '30 derniers jours', ms: 30 * 86_400_000, bucketMinutes: 720, xTicks: 6 },
} as const;

export type ChartRange = keyof typeof CHART_RANGES;

export function parseChartRange(value: unknown): ChartRange {
  return value === '7d' || value === '30d' ? value : '24h';
}

export async function getMonitorDetail(id: string, range: ChartRange, now = new Date()) {
  const db = getDb();
  const monitor = await db.monitor.findUnique({
    where: { id },
    include: { statusPages: { include: { statusPage: { select: { slug: true, title: true } } } } },
  });
  if (!monitor) return null;

  const { ms, bucketMinutes } = CHART_RANGES[range];
  const from = new Date(now.getTime() - ms);
  const [stats, series, incidents, recentChecks] = await Promise.all([
    getWindowStats(db, [id], now),
    getResponseTimeSeries(db, id, { from, to: now, bucketMinutes }),
    db.incident.findMany({
      where: { monitorId: id },
      orderBy: { startedAt: 'desc' },
      take: 10,
    }),
    db.checkResult.findMany({
      where: { monitorId: id },
      orderBy: { checkedAt: 'desc' },
      take: 15,
      select: {
        id: true,
        checkedAt: true,
        status: true,
        statusCode: true,
        responseTimeMs: true,
        errorKind: true,
        errorMessage: true,
      },
    }),
  ]);

  return { monitor, stats: stats.get(id), series, from, to: now, incidents, recentChecks };
}

export async function listStatusPages() {
  return getDb().statusPage.findMany({
    orderBy: { title: 'asc' },
    select: { id: true, slug: true, title: true },
  });
}

export async function listChannels() {
  const db = getDb();
  const [channels, failures] = await Promise.all([
    db.notificationChannel.findMany({ orderBy: { createdAt: 'asc' } }),
    db.notification.findMany({
      where: { state: 'FAILED' },
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: {
        channel: { select: { name: true } },
        incident: { select: { monitor: { select: { name: true } } } },
      },
    }),
  ]);
  return { channels, failures };
}

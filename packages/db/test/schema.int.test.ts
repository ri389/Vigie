import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createDb } from '../src/client';

const db = createDb({ connectionString: inject('databaseUrl'), maxConnections: 2 });

afterAll(async () => {
  await db.$disconnect();
});

beforeEach(async () => {
  await db.$executeRawUnsafe(
    'TRUNCATE "Monitor", "NotificationChannel", "StatusPage", "AdminUser" CASCADE',
  );
});

function createMonitor(overrides: { intervalSeconds?: number; timeoutMs?: number } = {}) {
  return db.monitor.create({
    data: {
      name: 'API',
      url: 'https://example.com',
      intervalSeconds: 60,
      timeoutMs: 10_000,
      ...overrides,
    },
  });
}

describe('Incident: one open incident per monitor', () => {
  it('rejects a second open incident for the same monitor', async () => {
    const monitor = await createMonitor();
    await db.incident.create({ data: { monitorId: monitor.id, startedAt: new Date() } });

    await expect(
      db.incident.create({ data: { monitorId: monitor.id, startedAt: new Date() } }),
    ).rejects.toThrow();
  });

  it('allows any number of resolved incidents next to an open one', async () => {
    const monitor = await createMonitor();
    const startedAt = new Date('2026-01-01T00:00:00Z');
    const resolvedAt = new Date('2026-01-01T00:05:00Z');
    await db.incident.createMany({
      data: [
        { monitorId: monitor.id, startedAt, resolvedAt, resolutionReason: 'RECOVERED' },
        { monitorId: monitor.id, startedAt, resolvedAt, resolutionReason: 'RECOVERED' },
        { monitorId: monitor.id, startedAt: new Date() },
      ],
    });
    expect(await db.incident.count({ where: { monitorId: monitor.id } })).toBe(3);
  });

  it('allows open incidents on different monitors', async () => {
    const [a, b] = await Promise.all([createMonitor(), createMonitor()]);
    await db.incident.create({ data: { monitorId: a.id, startedAt: new Date() } });
    await db.incident.create({ data: { monitorId: b.id, startedAt: new Date() } });
    expect(await db.incident.count({ where: { resolvedAt: null } })).toBe(2);
  });

  it('rejects an incident resolved before it started', async () => {
    const monitor = await createMonitor();
    await expect(
      db.incident.create({
        data: {
          monitorId: monitor.id,
          startedAt: new Date('2026-01-02T00:00:00Z'),
          resolvedAt: new Date('2026-01-01T00:00:00Z'),
        },
      }),
    ).rejects.toThrow();
  });
});

describe('Monitor constraints', () => {
  it('rejects an interval outside 30 s to 10 min', async () => {
    await expect(createMonitor({ intervalSeconds: 10, timeoutMs: 5_000 })).rejects.toThrow();
    await expect(createMonitor({ intervalSeconds: 601 })).rejects.toThrow();
  });

  it('rejects a timeout that is not shorter than the interval', async () => {
    await expect(createMonitor({ intervalSeconds: 30, timeoutMs: 30_000 })).rejects.toThrow();
  });
});

describe('DailyStat constraints', () => {
  it('rejects more successful checks than total checks', async () => {
    const monitor = await createMonitor();
    await expect(
      db.dailyStat.create({
        data: { monitorId: monitor.id, day: new Date('2026-01-01'), totalChecks: 1, upChecks: 2 },
      }),
    ).rejects.toThrow();
  });
});

describe('Notification outbox', () => {
  it('rejects a duplicate notification for the same incident, channel and event', async () => {
    const monitor = await createMonitor();
    const incident = await db.incident.create({
      data: { monitorId: monitor.id, startedAt: new Date() },
    });
    const channel = await db.notificationChannel.create({
      data: { type: 'EMAIL', name: 'Me', target: 'me@example.com' },
    });
    const data = { incidentId: incident.id, channelId: channel.id, event: 'OPENED' as const };

    await db.notification.create({ data });
    await expect(db.notification.create({ data })).rejects.toThrow();
    await db.notification.create({ data: { ...data, event: 'RESOLVED' } });
  });
});

describe('Cascading deletes', () => {
  it('removes all monitor data when a monitor is deleted', async () => {
    const monitor = await createMonitor();
    const page = await db.statusPage.create({ data: { slug: 'main', title: 'Main' } });
    await db.statusPageMonitor.create({ data: { statusPageId: page.id, monitorId: monitor.id } });
    await db.checkResult.create({
      data: { monitorId: monitor.id, checkedAt: new Date(), status: 'UP', statusCode: 200 },
    });
    await db.dailyStat.create({
      data: { monitorId: monitor.id, day: new Date('2026-01-01'), totalChecks: 1, upChecks: 1 },
    });
    await db.incident.create({ data: { monitorId: monitor.id, startedAt: new Date() } });

    await db.monitor.delete({ where: { id: monitor.id } });

    expect(await db.checkResult.count()).toBe(0);
    expect(await db.dailyStat.count()).toBe(0);
    expect(await db.incident.count()).toBe(0);
    expect(await db.statusPageMonitor.count()).toBe(0);
    expect(await db.statusPage.count()).toBe(1);
  });
});

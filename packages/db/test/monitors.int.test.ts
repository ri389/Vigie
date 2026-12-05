import { monitorConfigSchema } from '@vigie/core';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createDb } from '../src/client';
import {
  createMonitor,
  deleteMonitor,
  pauseMonitor,
  resumeMonitor,
  updateMonitor,
} from '../src/monitors';

const db = createDb({ connectionString: inject('databaseUrl'), maxConnections: 2 });

afterAll(() => db.$disconnect());
beforeEach(async () => {
  await db.$executeRawUnsafe('TRUNCATE "Monitor", "StatusPage" CASCADE');
});

const config = monitorConfigSchema.parse({
  name: 'API',
  url: 'https://example.com/health',
  intervalSeconds: 60,
  timeoutMs: 5_000,
});

async function pages() {
  const a = await db.statusPage.create({ data: { slug: 'a', title: 'A' } });
  const b = await db.statusPage.create({ data: { slug: 'b', title: 'B' } });
  return { a, b };
}

describe('createMonitor / updateMonitor', () => {
  it('creates a monitor shown on the chosen status pages, appended at the end', async () => {
    const { a } = await pages();
    const first = await createMonitor(db, config, [a.id]);
    const second = await createMonitor(db, { ...config, name: 'Web' }, [a.id]);

    const links = await db.statusPageMonitor.findMany({ orderBy: { position: 'asc' } });
    expect(links.map((l) => [l.monitorId, l.position])).toEqual([
      [first.id, 0],
      [second.id, 1],
    ]);
    expect(await db.monitor.findUniqueOrThrow({ where: { id: first.id } })).toMatchObject({
      status: 'PENDING',
      url: 'https://example.com/health',
      failureThreshold: 3,
    });
  });

  it('updates the configuration and status pages but keeps the state', async () => {
    const { a, b } = await pages();
    const { id } = await createMonitor(db, config, [a.id]);
    await db.monitor.update({ where: { id }, data: { status: 'UP', consecutiveFailures: 2 } });

    expect(await updateMonitor(db, id, { ...config, intervalSeconds: 300 }, [b.id])).toBe(true);

    expect(await db.monitor.findUniqueOrThrow({ where: { id } })).toMatchObject({
      intervalSeconds: 300,
      status: 'UP',
      consecutiveFailures: 2,
    });
    const links = await db.statusPageMonitor.findMany({ where: { monitorId: id } });
    expect(links.map((l) => l.statusPageId)).toEqual([b.id]);
  });

  it('reports an unknown monitor', async () => {
    expect(await updateMonitor(db, 'missing', config, [])).toBe(false);
  });
});

describe('pauseMonitor / resumeMonitor', () => {
  it('closes the open incident as paused, then resumes from PENDING', async () => {
    const { id } = await createMonitor(db, config);
    await db.monitor.update({ where: { id }, data: { status: 'DOWN', consecutiveFailures: 4 } });
    const incident = await db.incident.create({ data: { monitorId: id, startedAt: new Date(0) } });
    const at = new Date('2026-01-01T00:00:00Z');

    expect(await pauseMonitor(db, id, at)).toBe('paused');
    expect(await db.monitor.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'PAUSED',
      consecutiveFailures: 0,
    });
    expect(await db.incident.findUniqueOrThrow({ where: { id: incident.id } })).toMatchObject({
      resolvedAt: at,
      resolutionReason: 'MONITOR_PAUSED',
    });
    expect(await pauseMonitor(db, id)).toBe('already-paused');

    expect(await resumeMonitor(db, id)).toBe('resumed');
    expect((await db.monitor.findUniqueOrThrow({ where: { id } })).status).toBe('PENDING');
    expect(await resumeMonitor(db, id)).toBe('not-paused');
  });

  it('reports unknown monitors', async () => {
    expect(await pauseMonitor(db, 'missing')).toBe('not-found');
    expect(await resumeMonitor(db, 'missing')).toBe('not-found');
  });
});

describe('deleteMonitor', () => {
  it('deletes once', async () => {
    const { id } = await createMonitor(db, config);
    expect(await deleteMonitor(db, id)).toBe(true);
    expect(await deleteMonitor(db, id)).toBe(false);
  });
});

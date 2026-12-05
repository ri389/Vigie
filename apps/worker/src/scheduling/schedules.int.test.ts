import { monitorSchedulerId, type CheckJob } from '@vigie/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createMonitor, createTestDb, resetDatabase } from '../../test/helpers';
import { reconcileSchedules, syncMonitorSchedule } from './schedules';

const db = createTestDb();
const connection = new Redis(inject('redisUrl'), { maxRetriesPerRequest: null });
const queue = new Queue<CheckJob>('checks-test', { connection });

async function schedulers() {
  const list = await queue.getJobSchedulers(0, -1, true);
  return new Map(list.map((s) => [s.key, s.every]));
}

beforeEach(async () => {
  await resetDatabase(db);
  await queue.obliterate({ force: true });
});

afterAll(async () => {
  await queue.close();
  await connection.quit();
  await db.$disconnect();
});

describe('syncMonitorSchedule', () => {
  it('schedules an active monitor at its interval and removes it when paused', async () => {
    const monitor = { id: 'm1', intervalSeconds: 60, status: 'UP' };
    expect(await syncMonitorSchedule(queue, monitor.id, monitor)).toBe('scheduled');
    expect(await schedulers()).toEqual(new Map([[monitorSchedulerId('m1'), 60_000]]));

    expect(await syncMonitorSchedule(queue, 'm1', { ...monitor, status: 'PAUSED' })).toBe(
      'removed',
    );
    expect((await schedulers()).size).toBe(0);
  });

  it('updates the interval of an existing schedule', async () => {
    await syncMonitorSchedule(queue, 'm1', { id: 'm1', intervalSeconds: 60, status: 'UP' });
    await syncMonitorSchedule(queue, 'm1', { id: 'm1', intervalSeconds: 300, status: 'UP' });
    expect(await schedulers()).toEqual(new Map([[monitorSchedulerId('m1'), 300_000]]));
  });

  it('removes the schedule of a deleted monitor', async () => {
    await syncMonitorSchedule(queue, 'm1', { id: 'm1', intervalSeconds: 60, status: 'UP' });
    expect(await syncMonitorSchedule(queue, 'm1', null)).toBe('removed');
    expect((await schedulers()).size).toBe(0);
  });
});

describe('reconcileSchedules', () => {
  it('creates missing schedules, fixes drifted ones and removes orphans', async () => {
    const fresh = await createMonitor(db, { intervalSeconds: 60 });
    const drifted = await createMonitor(db, { intervalSeconds: 120 });
    const intact = await createMonitor(db, { intervalSeconds: 300 });
    const paused = await createMonitor(db);
    await db.monitor.update({ where: { id: paused.id }, data: { status: 'PAUSED' } });

    await syncMonitorSchedule(queue, drifted.id, { ...drifted, intervalSeconds: 30 });
    await syncMonitorSchedule(queue, intact.id, intact);
    await syncMonitorSchedule(queue, paused.id, { ...paused, status: 'UP' });
    await syncMonitorSchedule(queue, 'deleted-monitor', {
      id: 'x',
      intervalSeconds: 60,
      status: 'UP',
    });

    const report = await reconcileSchedules(db, queue);

    expect(report).toEqual({ created: 1, updated: 1, removed: 2, unchanged: 1 });
    expect(await schedulers()).toEqual(
      new Map([
        [monitorSchedulerId(fresh.id), 60_000],
        [monitorSchedulerId(drifted.id), 120_000],
        [monitorSchedulerId(intact.id), 300_000],
      ]),
    );
  });

  it('is a no-op when everything is in sync', async () => {
    await createMonitor(db);
    await reconcileSchedules(db, queue);
    expect(await reconcileSchedules(db, queue)).toEqual({
      created: 0,
      updated: 0,
      removed: 0,
      unchanged: 1,
    });
  });
});

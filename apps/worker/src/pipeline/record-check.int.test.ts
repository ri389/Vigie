import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createMonitor,
  createTestDb,
  downResult,
  resetDatabase,
  upResult,
} from '../../test/helpers';
import { recordCheck } from './record-check';

const db = createTestDb();

beforeEach(() => resetDatabase(db));
afterAll(() => db.$disconnect());

describe('recordCheck', () => {
  it('stores the result and updates the monitor state', async () => {
    const monitor = await createMonitor(db);
    const result = upResult();

    const outcome = await recordCheck(db, monitor.id, result);

    expect(outcome).toMatchObject({ recorded: true, changes: [] });
    const stored = await db.checkResult.findMany({ where: { monitorId: monitor.id } });
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ status: 'UP', statusCode: 200, responseTimeMs: 150 });
    const updated = await db.monitor.findUniqueOrThrow({ where: { id: monitor.id } });
    expect(updated).toMatchObject({
      status: 'UP',
      consecutiveFailures: 0,
      lastCheckedAt: result.checkedAt,
    });
  });

  it('opens an incident after N consecutive failures and resolves it on recovery', async () => {
    const monitor = await createMonitor(db, { failureThreshold: 3 });

    await recordCheck(db, monitor.id, downResult());
    await recordCheck(db, monitor.id, downResult());
    expect(await db.incident.count()).toBe(0);

    const third = downResult();
    const opening = await recordCheck(db, monitor.id, third);
    expect(opening).toMatchObject({ recorded: true, changes: [{ type: 'OPENED' }] });

    const incident = await db.incident.findFirstOrThrow({ where: { monitorId: monitor.id } });
    expect(incident).toMatchObject({
      startedAt: third.checkedAt,
      resolvedAt: null,
      errorKind: 'UNEXPECTED_STATUS',
    });
    expect((await db.monitor.findUniqueOrThrow({ where: { id: monitor.id } })).status).toBe('DOWN');

    await recordCheck(db, monitor.id, downResult());
    const recovery = upResult();
    const resolution = await recordCheck(db, monitor.id, recovery);
    expect(resolution).toMatchObject({
      recorded: true,
      changes: [{ type: 'RESOLVED', incidentId: incident.id }],
    });
    expect(await db.incident.findUniqueOrThrow({ where: { id: incident.id } })).toMatchObject({
      resolvedAt: recovery.checkedAt,
      resolutionReason: 'RECOVERED',
    });
    expect(await db.checkResult.count({ where: { monitorId: monitor.id } })).toBe(5);
  });

  it('never opens two incidents when failures are recorded concurrently', async () => {
    const monitor = await createMonitor(db, { failureThreshold: 1 });
    const outcomes = await Promise.all(
      Array.from({ length: 5 }, () => recordCheck(db, monitor.id, downResult())),
    );
    const opened = outcomes.flatMap((o) => (o.recorded ? o.changes : []));
    expect(opened).toHaveLength(1);
    expect(await db.incident.count({ where: { monitorId: monitor.id } })).toBe(1);
    expect(
      (await db.monitor.findUniqueOrThrow({ where: { id: monitor.id } })).consecutiveFailures,
    ).toBe(5);
  });

  it('discards results for a paused monitor', async () => {
    const monitor = await createMonitor(db);
    await db.monitor.update({ where: { id: monitor.id }, data: { status: 'PAUSED' } });

    expect(await recordCheck(db, monitor.id, downResult())).toEqual({
      recorded: false,
      reason: 'MONITOR_PAUSED',
    });
    expect(await db.checkResult.count()).toBe(0);
  });

  it('ignores results for a deleted monitor', async () => {
    expect(await recordCheck(db, 'missing', upResult())).toEqual({
      recorded: false,
      reason: 'MONITOR_NOT_FOUND',
    });
  });
});

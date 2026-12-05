/**
 * Monitor commands used by the admin dashboard. State transitions (pause,
 * resume) apply the rules of @vigie/core inside a transaction that locks the
 * monitor row, like the worker does when it records a check.
 */
import {
  pauseMonitor as pauseTransition,
  resumeMonitor as resumeTransition,
  type MonitorConfig,
  type MonitorStatus,
} from '@vigie/core';
import type { Db } from './client';
import type { Prisma } from './generated/prisma/client';

type Tx = Prisma.TransactionClient;

interface LockedMonitor {
  status: MonitorStatus;
  consecutiveFailures: number;
}

async function lockMonitor(tx: Tx, monitorId: string): Promise<LockedMonitor | null> {
  const rows = await tx.$queryRaw<LockedMonitor[]>`
    SELECT "status", "consecutiveFailures" FROM "Monitor" WHERE "id" = ${monitorId} FOR UPDATE`;
  return rows[0] ?? null;
}

/** Shows the monitor on exactly these status pages, keeping existing positions. */
async function setStatusPages(tx: Tx, monitorId: string, statusPageIds: readonly string[]) {
  await tx.statusPageMonitor.deleteMany({
    where: { monitorId, statusPageId: { notIn: [...statusPageIds] } },
  });
  for (const statusPageId of statusPageIds) {
    const last = await tx.statusPageMonitor.aggregate({
      where: { statusPageId },
      _max: { position: true },
    });
    await tx.statusPageMonitor.upsert({
      where: { statusPageId_monitorId: { statusPageId, monitorId } },
      create: { statusPageId, monitorId, position: (last._max.position ?? -1) + 1 },
      update: {},
    });
  }
}

export async function createMonitor(
  db: Db,
  config: MonitorConfig,
  statusPageIds: readonly string[] = [],
): Promise<{ id: string }> {
  return db.$transaction(async (tx) => {
    const monitor = await tx.monitor.create({ data: config, select: { id: true } });
    await setStatusPages(tx, monitor.id, statusPageIds);
    return monitor;
  });
}

/**
 * Updates the configuration. The current state is kept: a new threshold applies
 * from the next check (see evaluateCheck), a new URL from the next run.
 */
export async function updateMonitor(
  db: Db,
  monitorId: string,
  config: MonitorConfig,
  statusPageIds: readonly string[],
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    if (!(await lockMonitor(tx, monitorId))) return false;
    await tx.monitor.update({ where: { id: monitorId }, data: config });
    await setStatusPages(tx, monitorId, statusPageIds);
    return true;
  });
}

export type PauseOutcome = 'paused' | 'already-paused' | 'not-found';

/** Pauses monitoring; an open incident is closed with reason MONITOR_PAUSED (ADR-013). */
export async function pauseMonitor(
  db: Db,
  monitorId: string,
  at = new Date(),
): Promise<PauseOutcome> {
  return db.$transaction(async (tx) => {
    const monitor = await lockMonitor(tx, monitorId);
    if (!monitor) return 'not-found';
    if (monitor.status === 'PAUSED') return 'already-paused';

    const openIncident = await tx.incident.findFirst({
      where: { monitorId, resolvedAt: null },
      select: { id: true },
    });
    const { nextState, events } = pauseTransition(
      { ...monitor, hasOpenIncident: openIncident !== null },
      at,
    );
    await tx.monitor.update({
      where: { id: monitorId },
      data: { status: nextState.status, consecutiveFailures: nextState.consecutiveFailures },
    });
    for (const event of events) {
      if (event.type === 'INCIDENT_RESOLVED' && openIncident) {
        await tx.incident.update({
          where: { id: openIncident.id },
          data: { resolvedAt: event.at, resolutionReason: event.reason },
        });
      }
    }
    return 'paused';
  });
}

export type ResumeOutcome = 'resumed' | 'not-paused' | 'not-found';

export async function resumeMonitor(db: Db, monitorId: string): Promise<ResumeOutcome> {
  return db.$transaction(async (tx) => {
    const monitor = await lockMonitor(tx, monitorId);
    if (!monitor) return 'not-found';
    if (monitor.status !== 'PAUSED') return 'not-paused';
    const { nextState } = resumeTransition({ ...monitor, hasOpenIncident: false });
    await tx.monitor.update({
      where: { id: monitorId },
      data: { status: nextState.status, consecutiveFailures: nextState.consecutiveFailures },
    });
    return 'resumed';
  });
}

/** Deletes the monitor and, by cascade, its results, statistics and incidents. */
export async function deleteMonitor(db: Db, monitorId: string): Promise<boolean> {
  const { count } = await db.monitor.deleteMany({ where: { id: monitorId } });
  return count > 0;
}

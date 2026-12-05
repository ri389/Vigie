import { monitorSchedulerId, type CheckJob } from '@vigie/shared';
import type { Db } from '@vigie/db';
import type { Queue } from 'bullmq';

export interface SchedulableMonitor {
  id: string;
  intervalSeconds: number;
  status: string;
}

const SCHEDULER_PREFIX = monitorSchedulerId('');

const CHECK_JOB_OPTIONS = {
  // A failed check is a result, not an error: never retry it.
  attempts: 1,
  removeOnComplete: true,
  removeOnFail: { count: 1_000 },
} as const;

/**
 * Makes the checks queue reflect one monitor: a repeatable job when it is active,
 * nothing when it is paused or deleted (`monitor` null).
 */
export async function syncMonitorSchedule(
  queue: Queue<CheckJob>,
  monitorId: string,
  monitor: SchedulableMonitor | null,
): Promise<'scheduled' | 'removed'> {
  const schedulerId = monitorSchedulerId(monitorId);
  if (monitor === null || monitor.status === 'PAUSED') {
    await queue.removeJobScheduler(schedulerId);
    return 'removed';
  }
  await queue.upsertJobScheduler(
    schedulerId,
    { every: monitor.intervalSeconds * 1000 },
    { name: 'check', data: { monitorId }, opts: CHECK_JOB_OPTIONS },
  );
  return 'scheduled';
}

export interface ReconcileReport {
  created: number;
  updated: number;
  removed: number;
  unchanged: number;
}

/**
 * Aligns Redis schedules with the database, the source of truth. Runs at startup
 * and periodically, so a lost control message or a flushed Redis never leaves a
 * monitor unchecked for long.
 *
 * Schedulers whose interval already matches are left untouched: re-upserting them
 * would reset their timing and could trigger extra checks.
 */
export async function reconcileSchedules(db: Db, queue: Queue<CheckJob>): Promise<ReconcileReport> {
  const monitors = await db.monitor.findMany({
    where: { status: { not: 'PAUSED' } },
    select: { id: true, intervalSeconds: true, status: true },
  });

  const existing = new Map<string, number | undefined>();
  const pageSize = 500;
  for (let start = 0; ; start += pageSize) {
    const page = await queue.getJobSchedulers(start, start + pageSize - 1, true);
    for (const scheduler of page) {
      existing.set(scheduler.key, scheduler.every);
    }
    if (page.length < pageSize) break;
  }

  const report: ReconcileReport = { created: 0, updated: 0, removed: 0, unchanged: 0 };
  const wanted = new Set<string>();

  for (const monitor of monitors) {
    const schedulerId = monitorSchedulerId(monitor.id);
    wanted.add(schedulerId);
    const currentEvery = existing.get(schedulerId);
    if (currentEvery === monitor.intervalSeconds * 1000) {
      report.unchanged += 1;
      continue;
    }
    await syncMonitorSchedule(queue, monitor.id, monitor);
    if (existing.has(schedulerId)) report.updated += 1;
    else report.created += 1;
  }

  for (const schedulerId of existing.keys()) {
    if (schedulerId.startsWith(SCHEDULER_PREFIX) && !wanted.has(schedulerId)) {
      await queue.removeJobScheduler(schedulerId);
      report.removed += 1;
    }
  }

  return report;
}

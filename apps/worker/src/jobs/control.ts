import type { Db } from '@vigie/db';
import { monitorChangedJobSchema, type CheckJob } from '@vigie/shared';
import type { Job, Queue } from 'bullmq';
import type { Logger } from '../logger';
import { syncMonitorSchedule } from '../scheduling/schedules';

/** Applies a monitor change (create, update, pause, resume, delete) to its schedule. */
export function createControlProcessor(deps: {
  db: Db;
  checksQueue: Queue<CheckJob>;
  logger: Logger;
}) {
  return async (job: Pick<Job, 'data'>): Promise<'scheduled' | 'removed'> => {
    const { monitorId } = monitorChangedJobSchema.parse(job.data);
    const monitor = await deps.db.monitor.findUnique({
      where: { id: monitorId },
      select: { id: true, intervalSeconds: true, status: true },
    });
    const action = await syncMonitorSchedule(deps.checksQueue, monitorId, monitor);
    deps.logger.info({ monitorId, action }, 'Monitor schedule synchronized');
    return action;
  };
}

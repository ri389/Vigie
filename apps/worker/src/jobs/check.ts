import type { Db } from '@vigie/db';
import { checkJobSchema, type NotificationJob } from '@vigie/shared';
import type { Job, Queue } from 'bullmq';
import { runHttpCheck } from '../checker/http-checker';
import type { Logger } from '../logger';
import { enqueueNotificationJobs } from '../notifications/queue';
import { recordCheck, type RecordOutcome } from '../pipeline/record-check';

export interface CheckProcessorDeps {
  db: Db;
  logger: Logger;
  notificationsQueue: Queue<NotificationJob>;
  runCheck?: typeof runHttpCheck;
}

/** Runs the check of one monitor, records it and logs incident transitions. */
export function createCheckProcessor({
  db,
  logger,
  notificationsQueue,
  runCheck = runHttpCheck,
}: CheckProcessorDeps) {
  return async (job: Pick<Job, 'data'>): Promise<RecordOutcome | null> => {
    const { monitorId } = checkJobSchema.parse(job.data);

    // Loaded on every run so configuration changes apply to the next check.
    const monitor = await db.monitor.findUnique({
      where: { id: monitorId },
      select: {
        name: true,
        url: true,
        method: true,
        timeoutMs: true,
        expectedStatus: true,
        keyword: true,
        status: true,
      },
    });
    if (!monitor || monitor.status === 'PAUSED') {
      // Stale job left by a deleted or paused monitor; reconciliation removes its schedule.
      return null;
    }

    const result = await runCheck(monitor);
    const outcome = await recordCheck(db, monitorId, result);

    if (outcome.recorded) {
      // If this enqueue is lost, the periodic outbox flush picks the notifications up.
      await enqueueNotificationJobs(notificationsQueue, outcome.notificationIds);
      for (const change of outcome.changes) {
        logger.warn(
          { monitorId, monitor: monitor.name, incidentId: change.incidentId, event: change.event },
          change.type === 'OPENED' ? 'Incident opened' : 'Incident resolved',
        );
      }
      logger.debug(
        { monitorId, status: result.status, responseTimeMs: result.responseTimeMs },
        'Check recorded',
      );
    }
    return outcome;
  };
}

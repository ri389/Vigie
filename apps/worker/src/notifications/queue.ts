import type { NotificationJob } from '@vigie/shared';
import type { Queue } from 'bullmq';

export const NOTIFICATION_JOB_OPTIONS = {
  attempts: 5,
  // 30 s, 1 min, 2 min, 4 min: rides out a short SMTP or Telegram outage.
  backoff: { type: 'exponential', delay: 30_000 },
  removeOnComplete: true,
  removeOnFail: { count: 1_000 },
} as const;

/**
 * Enqueues delivery jobs. The job id is the notification id, so enqueuing the
 * same notification twice (outbox flush racing a normal enqueue) is a no-op.
 */
export async function enqueueNotificationJobs(
  queue: Queue<NotificationJob>,
  notificationIds: readonly string[],
): Promise<void> {
  if (notificationIds.length === 0) return;
  await queue.addBulk(
    notificationIds.map((notificationId) => ({
      name: 'deliver',
      data: { notificationId },
      opts: { ...NOTIFICATION_JOB_OPTIONS, jobId: notificationId },
    })),
  );
}

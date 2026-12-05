import type { Db } from '@vigie/db';
import { notificationJobSchema } from '@vigie/shared';
import { UnrecoverableError, type Job } from 'bullmq';
import type { Logger } from '../logger';
import { buildIncidentAlert } from '../notifications/messages';
import {
  NotifierNotConfiguredError,
  getNotifier,
  type NotifierRegistry,
} from '../notifications/notifiers';

export interface NotificationProcessorDeps {
  db: Db;
  notifiers: NotifierRegistry;
  logger: Logger;
  /** Base URL of the web app, used to link the status page in alerts. */
  publicBaseUrl: string | null;
}

export type DeliveryResult = 'sent' | 'skipped';

function errorMessage(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 500);
}

/**
 * Delivers one outbox notification. Delivery is at-least-once: if the provider
 * accepted the message but the process died before recording it, the retry sends
 * it again. A duplicate alert is preferable to a missing one.
 */
export function createNotificationProcessor(deps: NotificationProcessorDeps) {
  return async (job: Pick<Job, 'data' | 'attemptsMade' | 'opts'>): Promise<DeliveryResult> => {
    const { notificationId } = notificationJobSchema.parse(job.data);
    const notification = await deps.db.notification.findUnique({
      where: { id: notificationId },
      include: {
        channel: true,
        incident: {
          include: {
            monitor: {
              select: {
                name: true,
                url: true,
                statusPages: {
                  select: { statusPage: { select: { slug: true } } },
                  orderBy: { position: 'asc' },
                  take: 1,
                },
              },
            },
          },
        },
      },
    });

    if (notification?.state !== 'PENDING') return 'skipped';

    const { channel, incident } = notification;
    const slug = incident.monitor.statusPages[0]?.statusPage.slug;
    const message = buildIncidentAlert({
      event: notification.event,
      monitorName: incident.monitor.name,
      monitorUrl: incident.monitor.url,
      startedAt: incident.startedAt,
      resolvedAt: incident.resolvedAt,
      errorKind: incident.errorKind,
      errorMessage: incident.errorMessage,
      statusPageUrl: deps.publicBaseUrl && slug ? `${deps.publicBaseUrl}/status/${slug}` : null,
    });

    try {
      if (!channel.enabled) throw new UnrecoverableError('Channel was disabled before delivery');
      await getNotifier(deps.notifiers, channel.type).send(channel.target, message);
    } catch (error) {
      const unrecoverable =
        error instanceof UnrecoverableError || error instanceof NotifierNotConfiguredError;
      const lastAttempt = unrecoverable || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      await deps.db.notification.update({
        where: { id: notificationId },
        data: {
          attempts: { increment: 1 },
          lastError: errorMessage(error),
          ...(lastAttempt ? { state: 'FAILED' as const } : {}),
        },
      });
      deps.logger.error(
        { notificationId, channel: channel.type, lastAttempt, err: error },
        'Alert delivery failed',
      );
      throw unrecoverable && !(error instanceof UnrecoverableError)
        ? new UnrecoverableError(errorMessage(error))
        : error;
    }

    await deps.db.notification.update({
      where: { id: notificationId },
      data: { state: 'SENT', sentAt: new Date(), attempts: { increment: 1 }, lastError: null },
    });
    deps.logger.info(
      { notificationId, channel: channel.type, event: notification.event },
      'Alert sent',
    );
    return 'sent';
  };
}

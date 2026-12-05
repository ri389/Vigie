import { shouldNotify } from '@vigie/core';
import type { Db, Prisma } from '@vigie/db';
import type { IncidentChange } from '../pipeline/record-check';

type Tx = Prisma.TransactionClient;

/**
 * Writes one PENDING notification per enabled channel for each change that must be
 * announced. Called inside the transaction that opened or resolved the incident, so
 * an alert is recorded if and only if the incident change is committed.
 *
 * Returns the ids of the notifications to deliver.
 */
export async function enqueueIncidentNotifications(
  tx: Tx,
  changes: readonly IncidentChange[],
): Promise<string[]> {
  const toAnnounce = changes.filter((change) => shouldNotify(change.event));
  if (toAnnounce.length === 0) return [];

  const channels = await tx.notificationChannel.findMany({
    where: { enabled: true },
    select: { id: true },
  });
  if (channels.length === 0) return [];

  const created = await tx.notification.createManyAndReturn({
    data: toAnnounce.flatMap((change) =>
      channels.map((channel) => ({
        incidentId: change.incidentId,
        channelId: channel.id,
        event: change.type,
      })),
    ),
    skipDuplicates: true,
    select: { id: true },
  });
  return created.map((n) => n.id);
}

/**
 * Notifications still PENDING after `olderThanMs`: their job was lost (for example,
 * the process stopped between the commit and the enqueue). Re-enqueued periodically.
 */
export async function findStalePendingNotifications(
  db: Db,
  olderThanMs: number,
  now: Date = new Date(),
): Promise<string[]> {
  const rows = await db.notification.findMany({
    where: { state: 'PENDING', createdAt: { lt: new Date(now.getTime() - olderThanMs) } },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
    take: 500,
  });
  return rows.map((row) => row.id);
}

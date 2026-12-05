import type { Db } from '@vigie/db';
import { UnrecoverableError } from 'bullmq';
import { pino } from 'pino';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createMonitor, createTestDb, resetDatabase } from '../../test/helpers';
import type { AlertMessage } from '../notifications/messages';
import type { Notifier } from '../notifications/notifiers';
import { createNotificationProcessor } from './notify';

const db = createTestDb();
const logger = pino({ level: 'silent' });

beforeEach(() => resetDatabase(db));
afterAll(() => db.$disconnect());

function recordingNotifier(): Notifier & { sent: { target: string; message: AlertMessage }[] } {
  const sent: { target: string; message: AlertMessage }[] = [];
  return {
    sent,
    send(target, message) {
      sent.push({ target, message });
      return Promise.resolve();
    },
  };
}

const failingNotifier: Notifier = {
  send: () => Promise.reject(new Error('SMTP connection refused')),
};

async function createPendingNotification(database: Db, type: 'EMAIL' | 'TELEGRAM' = 'EMAIL') {
  const monitor = await createMonitor(database);
  const page = await database.statusPage.create({ data: { slug: 'main', title: 'Main' } });
  await database.statusPageMonitor.create({
    data: { statusPageId: page.id, monitorId: monitor.id },
  });
  const incident = await database.incident.create({
    data: {
      monitorId: monitor.id,
      startedAt: new Date('2026-01-01T10:00:00Z'),
      errorKind: 'TIMEOUT',
      errorMessage: 'Aucune réponse en 10000 ms',
    },
  });
  const channel = await database.notificationChannel.create({
    data: { type, name: 'Ops', target: type === 'EMAIL' ? 'ops@example.com' : '42' },
  });
  return database.notification.create({
    data: { incidentId: incident.id, channelId: channel.id, event: 'OPENED' },
  });
}

function job(notificationId: string, attemptsMade = 0) {
  return { data: { notificationId }, attemptsMade, opts: { attempts: 5 } };
}

describe('notification delivery', () => {
  it('sends the alert and marks the notification SENT', async () => {
    const notification = await createPendingNotification(db);
    const email = recordingNotifier();
    const process = createNotificationProcessor({
      db,
      logger,
      notifiers: { EMAIL: email },
      publicBaseUrl: 'https://status.example.com',
    });

    expect(await process(job(notification.id))).toBe('sent');

    expect(email.sent).toHaveLength(1);
    expect(email.sent[0]?.target).toBe('ops@example.com');
    expect(email.sent[0]?.message.subject).toBe('[Vigie] EN PANNE : API');
    expect(email.sent[0]?.message.text).toContain(
      'Page de statut : https://status.example.com/status/main',
    );
    const stored = await db.notification.findUniqueOrThrow({ where: { id: notification.id } });
    expect(stored).toMatchObject({ state: 'SENT', attempts: 1, lastError: null });
    expect(stored.sentAt).toBeInstanceOf(Date);
  });

  it('never sends a notification twice', async () => {
    const notification = await createPendingNotification(db);
    const email = recordingNotifier();
    const process = createNotificationProcessor({
      db,
      logger,
      notifiers: { EMAIL: email },
      publicBaseUrl: null,
    });

    await process(job(notification.id));
    expect(await process(job(notification.id))).toBe('skipped');
    expect(email.sent).toHaveLength(1);
  });

  it('keeps the notification PENDING between retries and FAILED after the last attempt', async () => {
    const notification = await createPendingNotification(db);
    const process = createNotificationProcessor({
      db,
      logger,
      notifiers: { EMAIL: failingNotifier },
      publicBaseUrl: null,
    });

    await expect(process(job(notification.id, 0))).rejects.toThrow('SMTP connection refused');
    expect(
      await db.notification.findUniqueOrThrow({ where: { id: notification.id } }),
    ).toMatchObject({
      state: 'PENDING',
      attempts: 1,
      lastError: 'SMTP connection refused',
    });

    await expect(process(job(notification.id, 4))).rejects.toThrow('SMTP connection refused');
    expect(
      await db.notification.findUniqueOrThrow({ where: { id: notification.id } }),
    ).toMatchObject({
      state: 'FAILED',
      attempts: 2,
    });
  });

  it('fails without retrying when the channel type is not configured', async () => {
    const notification = await createPendingNotification(db, 'TELEGRAM');
    const process = createNotificationProcessor({ db, logger, notifiers: {}, publicBaseUrl: null });

    await expect(process(job(notification.id))).rejects.toBeInstanceOf(UnrecoverableError);
    expect(
      await db.notification.findUniqueOrThrow({ where: { id: notification.id } }),
    ).toMatchObject({
      state: 'FAILED',
      lastError: 'TELEGRAM alerts are not configured on this server',
    });
  });

  it('does not send to a channel disabled after the incident', async () => {
    const notification = await createPendingNotification(db);
    await db.notificationChannel.update({
      where: { id: notification.channelId },
      data: { enabled: false },
    });
    const email = recordingNotifier();
    const process = createNotificationProcessor({
      db,
      logger,
      notifiers: { EMAIL: email },
      publicBaseUrl: null,
    });

    await expect(process(job(notification.id))).rejects.toBeInstanceOf(UnrecoverableError);
    expect(email.sent).toHaveLength(0);
  });
});

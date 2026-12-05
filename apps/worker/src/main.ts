import { aggregateRecentDays, createDb, purgeCheckResults } from '@vigie/db';
import {
  QUEUE_NAMES,
  type CheckJob,
  type MonitorChangedJob,
  type NotificationJob,
} from '@vigie/shared';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { loadWorkerEnv } from './env';
import { startHealthServer } from './health';
import { createCheckProcessor } from './jobs/check';
import { createControlProcessor } from './jobs/control';
import {
  createMaintenanceProcessor,
  scheduleMaintenanceTasks,
  type MaintenanceTask,
} from './jobs/maintenance';
import { createNotificationProcessor } from './jobs/notify';
import { createLogger } from './logger';
import {
  createEmailNotifier,
  createTelegramNotifier,
  type NotifierRegistry,
} from './notifications/notifiers';
import { findStalePendingNotifications } from './notifications/outbox';
import { enqueueNotificationJobs } from './notifications/queue';
import { reconcileSchedules } from './scheduling/schedules';

const env = loadWorkerEnv();
const logger = createLogger(env.LOG_LEVEL);
const db = createDb({
  connectionString: env.DATABASE_URL,
  maxConnections: env.CHECK_CONCURRENCY + 5,
});
// BullMQ requires maxRetriesPerRequest: null for blocking connections.
const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });

const checksQueue = new Queue<CheckJob>(QUEUE_NAMES.checks, { connection });
const notificationsQueue = new Queue<NotificationJob>(QUEUE_NAMES.notifications, { connection });
const maintenanceQueue = new Queue(QUEUE_NAMES.maintenance, { connection });

const notifiers: NotifierRegistry = {};
if (env.SMTP_HOST && env.SMTP_FROM) {
  notifiers.EMAIL = createEmailNotifier({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    user: env.SMTP_USER,
    password: env.SMTP_PASSWORD,
    from: env.SMTP_FROM,
  });
}
if (env.TELEGRAM_BOT_TOKEN) {
  notifiers.TELEGRAM = createTelegramNotifier({ botToken: env.TELEGRAM_BOT_TOKEN });
}

const maintenanceTasks: MaintenanceTask[] = [
  {
    name: 'reconcile-schedules',
    schedule: { every: 5 * 60_000 },
    run: () => reconcileSchedules(db, checksQueue),
  },
  {
    // Shortly after midnight UTC; the last 3 days are re-aggregated to absorb late results.
    name: 'aggregate-daily-stats',
    schedule: { pattern: '10 0 * * *', tz: 'UTC' },
    run: async () => ({ rows: await aggregateRecentDays(db, new Date(), 3) }),
  },
  {
    name: 'purge-check-results',
    schedule: { pattern: '30 0 * * *', tz: 'UTC' },
    run: async () => ({
      deleted: await purgeCheckResults(db, { now: new Date(), retentionDays: env.RETENTION_DAYS }),
    }),
  },
  {
    name: 'flush-outbox',
    schedule: { every: 60_000 },
    run: async () => {
      const ids = await findStalePendingNotifications(db, 2 * 60_000);
      await enqueueNotificationJobs(notificationsQueue, ids);
      return { requeued: ids.length };
    },
  },
];

const workers = [
  new Worker<CheckJob>(
    QUEUE_NAMES.checks,
    createCheckProcessor({ db, logger, notificationsQueue }),
    { connection, concurrency: env.CHECK_CONCURRENCY },
  ),
  new Worker<MonitorChangedJob>(
    QUEUE_NAMES.control,
    createControlProcessor({ db, checksQueue, logger }),
    { connection, concurrency: 1 },
  ),
  new Worker<NotificationJob>(
    QUEUE_NAMES.notifications,
    createNotificationProcessor({
      db,
      notifiers,
      logger,
      publicBaseUrl: env.PUBLIC_BASE_URL ?? null,
    }),
    { connection, concurrency: 5 },
  ),
  new Worker(QUEUE_NAMES.maintenance, createMaintenanceProcessor(maintenanceTasks, logger), {
    connection,
    concurrency: 1,
  }),
];

for (const worker of workers) {
  worker.on('failed', (job, error) => {
    logger.error({ queue: worker.name, jobId: job?.id, err: error }, 'Job failed');
  });
  worker.on('error', (error) => {
    logger.error({ queue: worker.name, err: error }, 'Worker error');
  });
}

const healthServer = await startHealthServer(env.WORKER_HEALTH_PORT, {
  database: async () => {
    await db.$queryRaw`SELECT 1`;
  },
  redis: async () => {
    await connection.ping();
  },
});

logger.info(await reconcileSchedules(db, checksQueue), 'Schedules reconciled at startup');
// Catch up on days missed while the worker was down (idempotent).
logger.info(
  { rows: await aggregateRecentDays(db, new Date(), env.RETENTION_DAYS) },
  'Daily statistics caught up',
);
await scheduleMaintenanceTasks(maintenanceQueue, maintenanceTasks);
logger.info(
  { concurrency: env.CHECK_CONCURRENCY, alertChannels: Object.keys(notifiers) },
  'Worker started',
);
if (Object.keys(notifiers).length === 0) {
  logger.warn('No alert provider configured: set SMTP_* or TELEGRAM_BOT_TOKEN to receive alerts');
}

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down: finishing in-flight jobs');
  healthServer.close();
  await Promise.all(workers.map((worker) => worker.close()));
  await Promise.all([checksQueue.close(), notificationsQueue.close(), maintenanceQueue.close()]);
  await connection.quit();
  await db.$disconnect();
  logger.info('Worker stopped');
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    shutdown(signal).then(
      () => process.exit(0),
      (error: unknown) => {
        logger.error({ err: error }, 'Error during shutdown');
        process.exit(1);
      },
    );
  });
}

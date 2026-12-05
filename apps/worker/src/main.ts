import { createDb } from '@vigie/db';
import { QUEUE_NAMES, type CheckJob, type MonitorChangedJob } from '@vigie/shared';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { loadWorkerEnv } from './env';
import { startHealthServer } from './health';
import { createCheckProcessor } from './jobs/check';
import { createControlProcessor } from './jobs/control';
import { createLogger } from './logger';
import { reconcileSchedules } from './scheduling/schedules';

const RECONCILE_EVERY_MS = 5 * 60_000;

const env = loadWorkerEnv();
const logger = createLogger(env.LOG_LEVEL);
const db = createDb({
  connectionString: env.DATABASE_URL,
  maxConnections: env.CHECK_CONCURRENCY + 2,
});
// BullMQ requires maxRetriesPerRequest: null for blocking connections.
const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });

const checksQueue = new Queue<CheckJob>(QUEUE_NAMES.checks, { connection });
const maintenanceQueue = new Queue(QUEUE_NAMES.maintenance, { connection });

const workers = [
  new Worker<CheckJob>(QUEUE_NAMES.checks, createCheckProcessor({ db, logger }), {
    connection,
    concurrency: env.CHECK_CONCURRENCY,
  }),
  new Worker<MonitorChangedJob>(
    QUEUE_NAMES.control,
    createControlProcessor({ db, checksQueue, logger }),
    { connection, concurrency: 1 },
  ),
  new Worker(
    QUEUE_NAMES.maintenance,
    async (job) => {
      if (job.name === 'reconcile-schedules') {
        const report = await reconcileSchedules(db, checksQueue);
        logger.info(report, 'Schedules reconciled');
        return report;
      }
      throw new Error(`Unknown maintenance job: ${job.name}`);
    },
    { connection, concurrency: 1 },
  ),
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

const startupReport = await reconcileSchedules(db, checksQueue);
logger.info(startupReport, 'Schedules reconciled at startup');
await maintenanceQueue.upsertJobScheduler(
  'reconcile-schedules',
  { every: RECONCILE_EVERY_MS },
  { name: 'reconcile-schedules', opts: { removeOnComplete: true, removeOnFail: 100 } },
);
logger.info({ concurrency: env.CHECK_CONCURRENCY }, 'Worker started');

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down: finishing in-flight jobs');
  healthServer.close();
  await Promise.all(workers.map((worker) => worker.close()));
  await Promise.all([checksQueue.close(), maintenanceQueue.close()]);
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

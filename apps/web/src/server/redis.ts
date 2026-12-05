import 'server-only';
import { QUEUE_NAMES, type MonitorChangedJob } from '@vigie/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { getEnv } from './env';

const globalForRedis = globalThis as unknown as {
  vigieRedis?: Redis;
  vigieControlQueue?: Queue<MonitorChangedJob>;
};

export function getRedis(): Redis {
  globalForRedis.vigieRedis ??= new Redis(getEnv().REDIS_URL, { maxRetriesPerRequest: null });
  return globalForRedis.vigieRedis;
}

function getControlQueue(): Queue<MonitorChangedJob> {
  globalForRedis.vigieControlQueue ??= new Queue<MonitorChangedJob>(QUEUE_NAMES.control, {
    connection: getRedis(),
  });
  return globalForRedis.vigieControlQueue;
}

/**
 * Tells the worker to re-sync this monitor's schedule. If Redis is unavailable,
 * the change is still saved: the worker's periodic reconciliation applies it
 * within five minutes.
 */
export async function notifyMonitorChanged(monitorId: string): Promise<void> {
  try {
    await getControlQueue().add(
      'monitor-changed',
      { monitorId },
      { removeOnComplete: true, removeOnFail: 100 },
    );
  } catch (error) {
    console.error('Could not notify the worker; reconciliation will catch up', error);
  }
}

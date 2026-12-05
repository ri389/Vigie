import { envFields, parseEnv } from '@vigie/shared';
import { z } from 'zod';

export const workerEnvSchema = z.object({
  NODE_ENV: envFields.nodeEnv,
  LOG_LEVEL: envFields.logLevel,
  DATABASE_URL: envFields.databaseUrl,
  REDIS_URL: envFields.redisUrl,
  /** How many checks run in parallel in this worker process. */
  CHECK_CONCURRENCY: z.coerce.number().int().min(1).max(200).default(20),
  /** Port of the worker's health endpoint (used by the Docker healthcheck). */
  WORKER_HEALTH_PORT: z.coerce.number().int().min(1).max(65_535).default(3001),
});

export type WorkerEnv = z.output<typeof workerEnvSchema>;

export function loadWorkerEnv(source: Record<string, string | undefined> = process.env): WorkerEnv {
  return parseEnv(workerEnvSchema, source);
}

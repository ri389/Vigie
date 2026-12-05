import { booleanEnv, envFields, optionalEnv, parseEnv } from '@vigie/shared';
import { z } from 'zod';

export const workerEnvSchema = z
  .object({
    NODE_ENV: envFields.nodeEnv,
    LOG_LEVEL: envFields.logLevel,
    DATABASE_URL: envFields.databaseUrl,
    REDIS_URL: envFields.redisUrl,
    /** How many checks run in parallel in this worker process. */
    CHECK_CONCURRENCY: z.coerce.number().int().min(1).max(200).default(20),
    /**
     * Days of raw check results kept before purge. Older days survive as daily
     * aggregates. At least 30, since the 30-day statistics read raw results.
     */
    RETENTION_DAYS: z.coerce.number().int().min(30).max(365).default(30),
    /** Port of the worker's health endpoint (used by the Docker healthcheck). */
    WORKER_HEALTH_PORT: z.coerce.number().int().min(1).max(65_535).default(3001),
    /** Public URL of the web app, used for links in alerts. */
    PUBLIC_BASE_URL: optionalEnv(
      z.url({ protocol: /^https?$/ }).transform((url) => url.replace(/\/+$/, '')),
    ),

    /** Email alerts are enabled when SMTP_HOST is set. */
    SMTP_HOST: optionalEnv(z.string().min(1)),
    SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(587),
    /** true for implicit TLS (port 465); false uses STARTTLS when offered. */
    SMTP_SECURE: booleanEnv(false),
    SMTP_USER: optionalEnv(z.string()),
    SMTP_PASSWORD: optionalEnv(z.string()),
    SMTP_FROM: optionalEnv(z.string().min(3)),

    /** Telegram alerts are enabled when a bot token is set. */
    TELEGRAM_BOT_TOKEN: optionalEnv(z.string().regex(/^\d+:[\w-]+$/, 'Invalid bot token format')),
  })
  .refine((env) => !env.SMTP_HOST || env.SMTP_FROM, {
    path: ['SMTP_FROM'],
    error: 'Required when SMTP_HOST is set',
  });

export type WorkerEnv = z.output<typeof workerEnvSchema>;

export function loadWorkerEnv(source: Record<string, string | undefined> = process.env): WorkerEnv {
  return parseEnv(workerEnvSchema, source);
}

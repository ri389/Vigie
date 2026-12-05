import { z } from 'zod';
import { DEFAULT_FAILURE_THRESHOLD } from '../incident/evaluate';
import { HTTP_METHODS } from '../types';

export const MONITOR_LIMITS = {
  intervalSeconds: { min: 30, max: 600 },
  timeoutMs: { min: 1_000, max: 60_000 },
  failureThreshold: { min: 1, max: 10 },
  keywordMaxLength: 200,
  nameMaxLength: 100,
  urlMaxLength: 2_048,
} as const;

/**
 * Validated configuration of an HTTP monitor, shared by the admin forms and the
 * worker. The timeout must be shorter than the interval so that two checks of the
 * same monitor never overlap.
 */
export const monitorConfigSchema = z
  .object({
    name: z.string().trim().min(1).max(MONITOR_LIMITS.nameMaxLength),
    url: z
      .url({ protocol: /^https?$/, error: 'Saisissez une URL en http ou https.' })
      .max(MONITOR_LIMITS.urlMaxLength),
    method: z.enum(HTTP_METHODS).default('GET'),
    intervalSeconds: z
      .number()
      .int()
      .min(MONITOR_LIMITS.intervalSeconds.min)
      .max(MONITOR_LIMITS.intervalSeconds.max),
    timeoutMs: z.number().int().min(MONITOR_LIMITS.timeoutMs.min).max(MONITOR_LIMITS.timeoutMs.max),
    expectedStatus: z.number().int().min(100).max(599).default(200),
    keyword: z
      .string()
      .trim()
      .max(MONITOR_LIMITS.keywordMaxLength)
      .transform((value) => (value === '' ? null : value))
      .nullable()
      .default(null),
    failureThreshold: z
      .number()
      .int()
      .min(MONITOR_LIMITS.failureThreshold.min)
      .max(MONITOR_LIMITS.failureThreshold.max)
      .default(DEFAULT_FAILURE_THRESHOLD),
  })
  .refine((config) => config.timeoutMs < config.intervalSeconds * 1000, {
    path: ['timeoutMs'],
    error: 'Le délai doit être inférieur à l’intervalle entre deux vérifications.',
  })
  .refine((config) => config.keyword === null || config.method !== 'HEAD', {
    path: ['keyword'],
    error: 'Un mot-clé ne peut pas être vérifié avec HEAD (réponse sans contenu).',
  });

export type MonitorConfigInput = z.input<typeof monitorConfigSchema>;
export type MonitorConfig = z.output<typeof monitorConfigSchema>;

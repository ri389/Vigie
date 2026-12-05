import 'server-only';
import { envFields, optionalEnv, parseEnv } from '@vigie/shared';
import { z } from 'zod';

const webEnvSchema = z.object({
  NODE_ENV: envFields.nodeEnv,
  DATABASE_URL: envFields.databaseUrl,
  REDIS_URL: envFields.redisUrl,
  /** Signs admin session cookies. Generate with `openssl rand -base64 48`. */
  SESSION_SECRET: z.string().min(32, 'Use at least 32 characters'),
  /** Public URL of the app. Session cookies are marked Secure when it is https. */
  PUBLIC_BASE_URL: optionalEnv(z.url({ protocol: /^https?$/ })),
  /** Status page shown at the site root. Without it, the root redirects to the admin. */
  DEFAULT_STATUS_PAGE: optionalEnv(z.string().regex(/^[a-z0-9-]+$/)),
});

export type WebEnv = z.output<typeof webEnvSchema>;

let cached: WebEnv | undefined;

/** Validated lazily so `next build` does not require runtime secrets. */
export function getEnv(): WebEnv {
  cached ??= parseEnv(webEnvSchema);
  return cached;
}

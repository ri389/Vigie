import 'server-only';
import { getRedis } from './redis';

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

/**
 * Fixed-window counter in Redis. Used to slow down password guessing on the
 * login form. Fails open: if Redis is down, logging in must still be possible.
 */
export async function hitRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  try {
    const redis = getRedis();
    const redisKey = `vigie:ratelimit:${key}`;
    const count = await redis.incr(redisKey);
    if (count === 1) await redis.expire(redisKey, windowSeconds);
    if (count <= limit) return { allowed: true, retryAfterSeconds: 0 };
    const ttl = await redis.ttl(redisKey);
    return { allowed: false, retryAfterSeconds: Math.max(ttl, 1) };
  } catch {
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

export async function resetRateLimit(key: string): Promise<void> {
  await getRedis()
    .del(`vigie:ratelimit:${key}`)
    .catch(() => undefined);
}

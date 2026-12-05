import type { CheckResult } from '@vigie/core';
import { createDb, type Db, type Monitor } from '@vigie/db';
import { inject } from 'vitest';

export function createTestDb(): Db {
  return createDb({ connectionString: inject('databaseUrl'), maxConnections: 5 });
}

export async function resetDatabase(db: Db): Promise<void> {
  await db.$executeRawUnsafe(
    'TRUNCATE "Monitor", "NotificationChannel", "StatusPage", "AdminUser" CASCADE',
  );
}

export function createMonitor(
  db: Db,
  data: { failureThreshold?: number; intervalSeconds?: number } = {},
): Promise<Monitor> {
  return db.monitor.create({
    data: {
      name: 'API',
      url: 'https://example.com',
      intervalSeconds: 60,
      timeoutMs: 10_000,
      ...data,
    },
  });
}

let clock = Date.UTC(2026, 0, 1);

export function upResult(): CheckResult {
  clock += 60_000;
  return { status: 'UP', checkedAt: new Date(clock), statusCode: 200, responseTimeMs: 150 };
}

export function downResult(): CheckResult {
  clock += 60_000;
  return {
    status: 'DOWN',
    checkedAt: new Date(clock),
    statusCode: 503,
    responseTimeMs: 40,
    errorKind: 'UNEXPECTED_STATUS',
    errorMessage: 'Expected HTTP 200, got 503',
  };
}

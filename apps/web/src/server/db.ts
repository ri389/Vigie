import 'server-only';
import { createDb, type Db } from '@vigie/db';
import { getEnv } from './env';

const globalForDb = globalThis as unknown as { vigieDb?: Db };

/** One client per process; reused across hot reloads in development. */
export function getDb(): Db {
  globalForDb.vigieDb ??= createDb({ connectionString: getEnv().DATABASE_URL, maxConnections: 10 });
  return globalForDb.vigieDb;
}

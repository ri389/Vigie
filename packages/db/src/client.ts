import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client';

export interface CreateDbOptions {
  connectionString: string;
  /** Maximum connections in the pg pool. */
  maxConnections?: number;
}

/**
 * Creates a Prisma client backed by the node-postgres driver adapter.
 * Each process (web, worker) creates exactly one and disconnects it on shutdown.
 */
export function createDb({ connectionString, maxConnections = 10 }: CreateDbOptions): PrismaClient {
  const adapter = new PrismaPg({ connectionString, max: maxConnections });
  return new PrismaClient({ adapter });
}

export type Db = PrismaClient;

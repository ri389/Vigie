import { GenericContainer, Wait } from 'testcontainers';
import type { TestProject } from 'vitest/node';
import setupDatabase from '../../../packages/db/test/global-setup';

declare module 'vitest' {
  export interface ProvidedContext {
    redisUrl: string;
  }
}

/** PostgreSQL (with migrations) and Redis, both disposable. */
export default async function setup(project: TestProject) {
  const [teardownDatabase, redis] = await Promise.all([
    setupDatabase(project),
    new GenericContainer('redis:7-alpine')
      .withExposedPorts(6379)
      .withWaitStrategy(Wait.forLogMessage('Ready to accept connections'))
      .start(),
  ]);
  project.provide('redisUrl', `redis://${redis.getHost()}:${String(redis.getMappedPort(6379))}`);

  return async () => {
    await Promise.all([teardownDatabase(), redis.stop()]);
  };
}

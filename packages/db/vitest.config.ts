import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'db',
    environment: 'node',
    globalSetup: ['./test/global-setup.ts'],
    // Starting a container and running migrations takes a few seconds.
    hookTimeout: 120_000,
    testTimeout: 30_000,
  },
});

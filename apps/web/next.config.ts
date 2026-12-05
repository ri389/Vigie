import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

// Development: the monorepo keeps a single .env at its root. In production the
// variables come from the container environment and this file does not exist.
const rootEnv = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const nextConfig: NextConfig = {
  output: 'standalone',
  // Trace files from the monorepo root, so the standalone output includes the
  // workspace packages and their dependencies.
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  // Internal workspace packages ship TypeScript sources (see ADR-011).
  transpilePackages: ['@vigie/core', '@vigie/db', '@vigie/shared'],
  // Native or driver packages must stay as runtime requires.
  serverExternalPackages: ['@node-rs/argon2', 'pg', '@prisma/adapter-pg'],
  poweredByHeader: false,
  reactStrictMode: true,
};

export default nextConfig;

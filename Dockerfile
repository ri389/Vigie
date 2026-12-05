# syntax=docker/dockerfile:1.7
# One build, three images (see ADR-023):
#   web     Next.js standalone server (status pages and admin)
#   worker  bundled check worker
#   tools   Prisma CLI, migrations and seed, run as one-off jobs

ARG NODE_VERSION=22

# --- Shared base -----------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    CI=true \
    NEXT_TELEMETRY_DISABLED=1
RUN corepack enable

# --- Build -----------------------------------------------------------------------
FROM base AS build
WORKDIR /repo
# Download dependencies from the lockfile alone, so this layer is reused as long
# as the lockfile does not change.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm fetch --frozen-lockfile
COPY . .
# The root postinstall generates the Prisma client.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --offline
RUN pnpm --filter @vigie/web build \
 && pnpm --filter @vigie/worker build
# Self-contained folders with a flat node_modules: the worker's production
# dependencies, and the database package with the Prisma CLI and tsx.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm --filter @vigie/worker deploy --prod --config.node-linker=hoisted /out/worker \
 && pnpm --filter @vigie/db deploy --config.node-linker=hoisted /out/tools

# --- Web ---------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS web
LABEL org.opencontainers.image.source=https://github.com/ri389/Vigie \
      org.opencontainers.image.licenses=MIT
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
CMD ["node", "apps/web/server.js"]

# --- Worker ------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS worker
LABEL org.opencontainers.image.source=https://github.com/ri389/Vigie \
      org.opencontainers.image.licenses=MIT
WORKDIR /app
ENV NODE_ENV=production \
    WORKER_HEALTH_PORT=3001
COPY --from=build --chown=node:node /out/worker ./
USER node
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + process.env.WORKER_HEALTH_PORT + '/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
CMD ["node", "--enable-source-maps", "dist/main.js"]

# --- Tools (migrations and seed) -------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS tools
LABEL org.opencontainers.image.source=https://github.com/ri389/Vigie \
      org.opencontainers.image.licenses=MIT
WORKDIR /app
ENV NODE_ENV=production \
    NPM_CONFIG_UPDATE_NOTIFIER=false
COPY --from=build --chown=node:node /out/tools ./
USER node
# docker compose runs this once before starting the web app and the worker.
# Seed: docker compose run --rm migrate npm run seed
CMD ["npm", "run", "migrate:deploy"]

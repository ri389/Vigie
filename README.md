# Vigie

Self-hosted uptime monitoring with a public status page.

Vigie checks that websites and APIs respond, measures their availability, alerts by email
and Telegram when something goes down, and publishes a fast, JavaScript-free status page.

> **Status:** work in progress. See the roadmap below.

## Stack

Next.js (App Router) · TypeScript (strict) · PostgreSQL + Prisma · BullMQ + Redis ·
Docker Compose · Vitest · GitHub Actions

## Local development

Requirements: Node.js 22+, pnpm 9+, Docker.

```bash
pnpm install
cp .env.example .env          # adjust host ports if the defaults are taken
pnpm infra:up                 # PostgreSQL, Redis and Mailpit (http://localhost:8025)
pnpm db:migrate               # apply migrations
pnpm db:seed                  # admin account + demo data
pnpm test
```

| Command           | Description                          |
| ----------------- | ------------------------------------ |
| `pnpm lint`       | ESLint (type-aware)                  |
| `pnpm typecheck`  | TypeScript in every workspace        |
| `pnpm test`       | Vitest across all workspaces         |
| `pnpm format`     | Prettier                             |
| `pnpm infra:up`   | Start the development infrastructure |
| `pnpm infra:down` | Stop it                              |

## Roadmap

- [x] Step 0: Tooling, CI, development infrastructure
- [x] Step 1: Pure domain logic (incidents, uptime, statistics)
- [x] Step 2: Database schema, migrations, seed
- [x] Step 3: Check worker
- [x] Step 4: Email and Telegram alerts
- [x] Step 5: Statistics and data retention
- [x] Step 6: Public status page
- [ ] Step 7: Admin dashboard
- [ ] Step 8: Production images, deployment guide

## Design decisions

Every significant technical choice is recorded in [docs/decisions.md](docs/decisions.md).

## License

[MIT](LICENSE)

# Vigie

Self-hosted uptime monitoring with a public status page.

Vigie checks that websites and APIs respond, measures their availability and response
times, alerts by email and Telegram when something goes down, and publishes a fast status
page that works without JavaScript. The user interface is in French.

![Public status page](docs/screenshots/status-page.png)

## Features

- **HTTP(S) checks** every 30 s to 10 min: expected status code, optional keyword in the
  body, timeout, GET, HEAD or POST.
- **Incidents without false alarms**: an incident opens after N consecutive failures
  (3 by default) and resolves itself when the service answers again.
- **Alerts** by email and Telegram when an incident opens and when it is resolved.
  Delivery goes through a transactional outbox: no alert is lost or sent twice if a
  process restarts.
- **Statistics**: uptime over 24 h, 7 days and 30 days, average and 95th percentile
  response times, computed in SQL.
- **Public status page** `/status/[slug]`: current state, 90-day history bar, recent
  incidents. Server-rendered and cached (ISR): about 11 kB of compressed HTML, no
  JavaScript required.
- **Admin dashboard**: monitors, response-time chart, incidents, latest checks and alert
  channels. Protected by argon2id passwords, signed session cookies and rate-limited
  login.
- **Retention**: raw results are kept 30 days. Older days stay available as daily
  aggregates for the 90-day history.

![Monitor detail in the admin dashboard](docs/screenshots/admin-monitor.png)

## Architecture

```mermaid
flowchart LR
    visitor([Visitor]) -->|HTTPS| caddy[Caddy]
    admin([Admin]) -->|HTTPS| caddy
    caddy --> web["web<br/>Next.js: status pages, admin"]
    web -->|reads, admin commands| pg[(PostgreSQL)]
    web -->|monitor changed| redis[(Redis<br/>BullMQ queues)]
    redis --> worker["worker<br/>scheduled checks"]
    worker -->|results, incidents, outbox| pg
    worker -->|HTTP checks| targets([Monitored sites and APIs])
    worker -->|alerts| notify([SMTP / Telegram])
```

- **web** (`apps/web`) serves the status pages and the admin. It never runs checks: when
  a monitor changes, it publishes a message that the worker picks up.
- **worker** (`apps/worker`) schedules one repeatable BullMQ job per monitor, runs the
  checks, records each result and the incident transitions in one transaction, and
  delivers alerts. It also aggregates daily statistics and purges old results.
- **Domain logic** (`packages/core`) has no framework dependency: incident rules,
  uptime, percentiles and validation are plain functions, unit-tested.

```text
apps/
  web/        Next.js App Router: status pages, admin, server actions
  worker/     BullMQ worker: checker, incident pipeline, notifications, maintenance
packages/
  core/       Pure domain logic and validation schemas (Zod)
  db/         Prisma schema, migrations, seed, queries
  shared/     Environment validation, queue names and job schemas
docs/
  decisions.md   Architecture decision records (in French)
```

## Quick start with Docker

Requirements: Docker with Compose v2.

```bash
cp .env.example .env
# Set POSTGRES_PASSWORD, SESSION_SECRET (openssl rand -base64 48),
# ADMIN_EMAIL and ADMIN_PASSWORD (12 characters or more).
docker compose up -d                      # builds the images, migrates, starts
docker compose run --rm migrate npm run seed  # admin account + demo status page
```

Then open:

- http://localhost:3000/status/demo for the demo status page
- http://localhost:3000/admin for the admin dashboard

The worker schedules the seeded monitors within 5 minutes (or immediately after
`docker compose restart worker`). Monitors created from the admin start at once.

## Local development

Requirements: Node.js 22+, pnpm 9+, Docker.

```bash
pnpm install
cp .env.example .env          # adjust host ports if the defaults are taken
pnpm infra:up                 # PostgreSQL, Redis and Mailpit (http://localhost:8025)
pnpm db:migrate               # apply migrations
pnpm db:seed                  # admin account + demo data
pnpm dev:worker               # in one terminal
pnpm dev:web                  # in another: http://localhost:3000
```

Set `SEED_DEMO_HISTORY=true` before seeding to generate 89 days of synthetic history,
so the status page looks lived-in from the start. In development, Mailpit catches every
alert email.

| Command           | Description                                    |
| ----------------- | ---------------------------------------------- |
| `pnpm lint`       | ESLint (type-aware)                            |
| `pnpm typecheck`  | TypeScript in every workspace                  |
| `pnpm test`       | Vitest: unit and integration tests             |
| `pnpm format`     | Prettier                                       |
| `pnpm infra:up`   | Start the development infrastructure           |
| `pnpm infra:down` | Stop it                                        |
| `pnpm db:studio`  | Prisma Studio, to browse and edit the database |

Integration tests start their own PostgreSQL, Redis and Mailpit containers with
Testcontainers: Docker must be running.

## Configuration

Every variable is documented in [.env.example](.env.example) and validated at startup
with Zod: an invalid value stops the process with a message listing every problem.

| Variable                                   | Used by     | Purpose                                                  |
| ------------------------------------------ | ----------- | -------------------------------------------------------- |
| `POSTGRES_PASSWORD`                        | Compose     | PostgreSQL password                                      |
| `SESSION_SECRET`                           | web         | Signs admin session cookies (32+ characters)             |
| `PUBLIC_BASE_URL`                          | web, worker | Public URL: links in alerts, `Secure` cookies when HTTPS |
| `DEFAULT_STATUS_PAGE`                      | web         | Status page shown at `/` (its slug)                      |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_*`         | worker      | Email alerts (enabled when `SMTP_HOST` is set)           |
| `TELEGRAM_BOT_TOKEN`                       | worker      | Telegram alerts (enabled when set)                       |
| `CHECK_CONCURRENCY`                        | worker      | Checks run in parallel (default 20)                      |
| `RETENTION_DAYS`                           | worker      | Days of raw results kept (default and minimum 30)        |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`            | seed        | Admin account created or updated by the seed             |
| `SEED_DEMO`                                | seed        | Demo monitors (`true`) or an empty `/status/status` page |
| `ALERT_EMAIL_TO`, `ALERT_TELEGRAM_CHAT_ID` | seed        | Default alert channels                                   |

With Docker Compose, `DATABASE_URL` and `REDIS_URL` are set by `docker-compose.yml`.

### Telegram alerts

1. Create a bot with [@BotFather](https://t.me/BotFather) and set `TELEGRAM_BOT_TOKEN`.
2. Each recipient opens the bot and presses **Start** (a bot cannot write first).
3. Get the chat id from [@userinfobot](https://t.me/userinfobot), or from
   `https://api.telegram.org/bot<TOKEN>/getUpdates` after sending the bot a message.
   Group chat ids are negative.
4. Add the chat id in **Admin → Canaux d'alerte**.

## Deployment on a VPS

The CI publishes three images to GitHub Container Registry for every commit on `main`:
`vigie-web`, `vigie-worker` and `vigie-tools` (migrations and seed), tagged `latest` and
`sha-<commit>`. A server only needs Docker, `docker-compose.yml`, `deploy/Caddyfile` and
a `.env`.

**1. Prepare the server.** Any Linux VPS with 1 GB of RAM is enough. Install Docker,
open ports 80 and 443, and point a DNS record (for example `status.example.com`) to the
server.

**2. Copy the files.**

```bash
git clone https://github.com/ri389/Vigie.git && cd Vigie
cp .env.example .env
```

In `.env`, set at least:

```dotenv
NODE_ENV=production
POSTGRES_PASSWORD=<long random password>
SESSION_SECRET=<openssl rand -base64 48>
PUBLIC_BASE_URL=https://status.example.com
VIGIE_DOMAIN=status.example.com
ADMIN_EMAIL=you@example.com
ADMIN_PASSWORD=<12 characters or more>
SEED_DEMO=false
DEFAULT_STATUS_PAGE=status
# SMTP_* and/or TELEGRAM_BOT_TOKEN for alerts
```

**3. Start.** Container images on GHCR are private when first published: make the three
packages public in the GitHub package settings, or log in first with a token that has
the `read:packages` scope (`docker login ghcr.io`).

```bash
docker compose pull
docker compose --profile https up -d
docker compose run --rm migrate npm run seed
```

The `https` profile adds Caddy, which obtains and renews the TLS certificate
automatically. The status page is at `https://status.example.com` and the admin at
`/admin`. With `SEED_DEMO=false`, the seed creates the admin account and an empty status
page: create monitors in the admin and tick **Afficher sur les pages de statut**.

**Updates.** Pull and restart: the `migrate` service applies new migrations before the
web app and the worker start.

```bash
git pull                      # docker-compose.yml and Caddyfile changes
docker compose pull
docker compose --profile https up -d
```

To pin a version, set `VIGIE_VERSION=sha-<commit>` in `.env`.

**Another administrator.** Run the seed with their credentials. An existing email gets
its password replaced, so the same command resets a forgotten password.

```bash
docker compose run --rm -e ADMIN_EMAIL=alice@example.com -e ADMIN_PASSWORD='<password>' \
  migrate npm run seed
```

**Backups.** Everything worth keeping is in PostgreSQL (Redis only holds queues, rebuilt
from the database at startup).

```bash
docker compose exec -T postgres pg_dump -U vigie -Fc vigie > vigie-$(date +%F).dump
# Restore into an empty database:
docker compose exec -T postgres pg_restore -U vigie -d vigie --clean < vigie-YYYY-MM-DD.dump
```

**Logs and health.**

```bash
docker compose ps                 # every service reports healthy or not
docker compose logs -f worker     # JSON logs (pino)
```

## Quality

- **Tests**: Vitest unit tests for the domain logic and the UI helpers, integration
  tests against real PostgreSQL, Redis and Mailpit containers (Testcontainers).
- **CI** (GitHub Actions): formatting, ESLint, TypeScript and tests, then the three Docker
  images are built, the whole stack is started from them and smoke-tested (health
  checks, seed, status page, admin redirect), and only then pushed to GHCR.
- **Decisions**: every significant technical choice is recorded in
  [docs/decisions.md](docs/decisions.md) (in French).

## License

[MIT](LICENSE)

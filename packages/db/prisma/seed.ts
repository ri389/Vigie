/**
 * Development and demo seed. Idempotent: running it twice does not duplicate data.
 *
 * - Creates (or updates the password of) the admin account from ADMIN_EMAIL / ADMIN_PASSWORD.
 * - On an empty database, creates a demo status page with a few monitors, or with
 *   SEED_DEMO=false an empty status page (slug "status") for your own monitors.
 * - With SEED_DEMO_HISTORY=true, also generates 90 days of synthetic daily statistics
 *   and a few past incidents so the status page is meaningful on first launch.
 *   Synthetic data is deterministic (seeded PRNG) and only ever written for past days.
 */
import { addUtcDays, startOfUtcDay } from '@vigie/core';
import { optionalEnv, parseEnv } from '@vigie/shared';
import { z } from 'zod';
import { createDb, type Db } from '../src/client';
import type { HttpMethod } from '../src/generated/prisma/client';
import { hashPassword } from '../src/password';

const env = parseEnv(
  z.object({
    DATABASE_URL: z.string().min(1),
    ADMIN_EMAIL: z.email().transform((email) => email.toLowerCase()),
    ADMIN_PASSWORD: z.string().min(12, 'Use at least 12 characters'),
    SEED_DEMO: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
    SEED_DEMO_HISTORY: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    ALERT_EMAIL_TO: optionalEnv(z.email()),
    ALERT_TELEGRAM_CHAT_ID: optionalEnv(z.string().regex(/^-?\d+$/, 'Must be a numeric chat id')),
  }),
);

interface DemoMonitor {
  name: string;
  url: string;
  method?: HttpMethod;
  intervalSeconds: number;
  timeoutMs: number;
  expectedStatus?: number;
  keyword?: string;
  /** Probability that a past day had some downtime, for the synthetic history. */
  flakiness: number;
  /** Share of failed checks on every past day, for a constantly unreliable service. */
  failureRate?: number;
}

const DEMO_MONITORS: DemoMonitor[] = [
  {
    name: 'Site d’exemple',
    url: 'https://example.com',
    intervalSeconds: 60,
    timeoutMs: 10_000,
    keyword: 'Example Domain',
    flakiness: 0.02,
  },
  {
    name: 'API de statut GitHub',
    url: 'https://www.githubstatus.com/api/v2/status.json',
    intervalSeconds: 120,
    timeoutMs: 10_000,
    keyword: 'indicator',
    flakiness: 0.05,
  },
  {
    name: 'Wikipédia',
    url: 'https://www.wikipedia.org',
    method: 'HEAD',
    intervalSeconds: 300,
    timeoutMs: 15_000,
    flakiness: 0.01,
  },
  {
    // Answers 503 one time in ten (weighted random status): with the 3-failure rule,
    // an incident opens every few days, which demonstrates incidents and alerts.
    name: 'Point d’accès instable',
    url: 'https://httpbin.org/status/200:9,503:1',
    intervalSeconds: 300,
    timeoutMs: 15_000,
    flakiness: 0.3,
    failureRate: 0.1,
  },
];

const HISTORY_DAYS = 90;

/** Small deterministic PRNG (mulberry32), so demo data is identical on every run. */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

async function seedAdmin(db: Db): Promise<void> {
  const passwordHash = await hashPassword(env.ADMIN_PASSWORD);
  await db.adminUser.upsert({
    where: { email: env.ADMIN_EMAIL },
    create: { email: env.ADMIN_EMAIL, passwordHash },
    update: { passwordHash },
  });
  console.log(`Admin account ready: ${env.ADMIN_EMAIL}`);
}

async function seedAlertChannels(db: Db): Promise<void> {
  const channels = [
    env.ALERT_EMAIL_TO && {
      type: 'EMAIL' as const,
      name: 'Email par défaut',
      target: env.ALERT_EMAIL_TO,
    },
    env.ALERT_TELEGRAM_CHAT_ID && {
      type: 'TELEGRAM' as const,
      name: 'Telegram par défaut',
      target: env.ALERT_TELEGRAM_CHAT_ID,
    },
  ].filter((channel) => !!channel);

  for (const channel of channels) {
    await db.notificationChannel.upsert({
      where: { type_target: { type: channel.type, target: channel.target } },
      create: channel,
      update: {},
    });
    console.log(`Alert channel ready: ${channel.type} ${channel.target}`);
  }
}

async function seedHistory(db: Db, monitorId: string, demo: DemoMonitor, index: number) {
  const random = createRandom(index + 1);
  const today = startOfUtcDay(new Date());
  const checksPerDay = Math.floor(86_400 / demo.intervalSeconds);
  const baseResponse = 80 + Math.floor(random() * 200);

  for (let offset = HISTORY_DAYS - 1; offset >= 1; offset -= 1) {
    const day = addUtcDays(today, -offset);
    const hadDowntime = random() < demo.flakiness;
    const failedChecks =
      demo.failureRate === undefined
        ? hadDowntime
          ? 1 + Math.floor(random() * checksPerDay * 0.06)
          : 0
        : Math.round(checksPerDay * demo.failureRate * (0.7 + random() * 0.6));
    const avg = baseResponse + Math.floor(random() * 40);

    await db.dailyStat.create({
      data: {
        monitorId,
        day,
        totalChecks: checksPerDay,
        upChecks: checksPerDay - failedChecks,
        avgResponseMs: avg,
        p95ResponseMs: Math.round(avg * (1.6 + random())),
      },
    });

    // At most one synthetic incident per day keeps the incident list readable.
    if (hadDowntime && failedChecks >= 3) {
      const startedAt = new Date(day.getTime() + Math.floor(random() * 20) * 3_600_000);
      await db.incident.create({
        data: {
          monitorId,
          startedAt,
          resolvedAt: new Date(
            startedAt.getTime() + Math.min(failedChecks, 12) * demo.intervalSeconds * 1000,
          ),
          resolutionReason: 'RECOVERED',
          errorKind: random() < 0.5 ? 'TIMEOUT' : 'UNEXPECTED_STATUS',
          errorMessage: 'Incident de démonstration',
        },
      });
    }
  }
}

async function seedDemo(db: Db): Promise<void> {
  if ((await db.monitor.count()) > 0) {
    console.log('Monitors already exist: demo data skipped.');
    return;
  }

  const page = await db.statusPage.create({
    data: {
      slug: 'demo',
      title: 'Démo Vigie',
      description: 'État en direct de quelques services publics, surveillés par Vigie.',
    },
  });

  for (const [index, demo] of DEMO_MONITORS.entries()) {
    const { flakiness: _flakiness, failureRate: _failureRate, ...config } = demo;
    const monitor = await db.monitor.create({ data: config });
    await db.statusPageMonitor.create({
      data: { statusPageId: page.id, monitorId: monitor.id, position: index },
    });
    if (env.SEED_DEMO_HISTORY) {
      await seedHistory(db, monitor.id, demo, index);
    }
  }

  console.log(
    `Demo status page /status/${page.slug} with ${String(DEMO_MONITORS.length)} monitors` +
      (env.SEED_DEMO_HISTORY
        ? ` and ${String(HISTORY_DAYS - 1)} past days of synthetic history.`
        : '.'),
  );
}

/** Production start: one empty status page, to which monitors are added from the admin. */
async function seedEmptyStatusPage(db: Db): Promise<void> {
  if ((await db.statusPage.count()) > 0) return;
  const page = await db.statusPage.create({
    data: { slug: 'status', title: 'État des services' },
  });
  console.log(`Empty status page /status/${page.slug}: show monitors on it from the admin.`);
}

const db = createDb({ connectionString: env.DATABASE_URL, maxConnections: 2 });
try {
  await seedAdmin(db);
  await seedAlertChannels(db);
  if (env.SEED_DEMO) await seedDemo(db);
  else await seedEmptyStatusPage(db);
} finally {
  await db.$disconnect();
}

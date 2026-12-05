import { EnvValidationError } from '@vigie/shared';
import { describe, expect, it } from 'vitest';
import { loadWorkerEnv } from './env';

const base = {
  DATABASE_URL: 'postgresql://vigie:vigie@localhost:5432/vigie',
  REDIS_URL: 'redis://localhost:6379',
};

describe('loadWorkerEnv', () => {
  it('applies defaults and leaves alert providers disabled', () => {
    const env = loadWorkerEnv(base);
    expect(env).toMatchObject({ CHECK_CONCURRENCY: 20, SMTP_PORT: 587, SMTP_SECURE: false });
    expect(env.SMTP_HOST).toBeUndefined();
    expect(env.TELEGRAM_BOT_TOKEN).toBeUndefined();
  });

  it('requires SMTP_FROM when SMTP_HOST is set', () => {
    expect(() => loadWorkerEnv({ ...base, SMTP_HOST: 'smtp.example.com' })).toThrow(
      EnvValidationError,
    );
  });

  it('normalizes the public base URL', () => {
    expect(
      loadWorkerEnv({ ...base, PUBLIC_BASE_URL: 'https://status.example.com/' }).PUBLIC_BASE_URL,
    ).toBe('https://status.example.com');
  });

  it('validates the Telegram token format', () => {
    expect(() => loadWorkerEnv({ ...base, TELEGRAM_BOT_TOKEN: 'nope' })).toThrow(
      EnvValidationError,
    );
    expect(
      loadWorkerEnv({ ...base, TELEGRAM_BOT_TOKEN: '123456:ABC-def_123' }).TELEGRAM_BOT_TOKEN,
    ).toBe('123456:ABC-def_123');
  });
});

describe('RETENTION_DAYS', () => {
  it('defaults to 30 and refuses less, since 30-day stats read raw results', () => {
    expect(loadWorkerEnv(base).RETENTION_DAYS).toBe(30);
    expect(() => loadWorkerEnv({ ...base, RETENTION_DAYS: '7' })).toThrow(EnvValidationError);
    expect(loadWorkerEnv({ ...base, RETENTION_DAYS: '90' }).RETENTION_DAYS).toBe(90);
  });
});

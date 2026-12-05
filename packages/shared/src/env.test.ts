import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { EnvValidationError, booleanEnv, envFields, optionalEnv, parseEnv } from './env';

const schema = z.object({
  NODE_ENV: envFields.nodeEnv,
  DATABASE_URL: envFields.databaseUrl,
  REDIS_URL: envFields.redisUrl,
  PORT: z.coerce.number().int().positive().default(3000),
});

const validSource = {
  DATABASE_URL: 'postgresql://vigie:vigie@localhost:5432/vigie',
  REDIS_URL: 'redis://localhost:6379',
};

describe('parseEnv', () => {
  it('returns typed values and applies defaults', () => {
    const env = parseEnv(schema, validSource);
    expect(env).toEqual({
      NODE_ENV: 'development',
      DATABASE_URL: validSource.DATABASE_URL,
      REDIS_URL: validSource.REDIS_URL,
      PORT: 3000,
    });
  });

  it('coerces numeric strings', () => {
    expect(parseEnv(schema, { ...validSource, PORT: '8080' }).PORT).toBe(8080);
  });

  it('reports every invalid variable at once', () => {
    let caught: unknown;
    try {
      parseEnv(schema, { REDIS_URL: 'http://localhost', PORT: '-1' });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(EnvValidationError);
    const keys = (caught as EnvValidationError).issues.map((issue) => issue.split(':')[0]);
    expect(keys).toEqual(expect.arrayContaining(['DATABASE_URL', 'REDIS_URL', 'PORT']));
  });

  it('rejects a database URL with the wrong protocol', () => {
    expect(() =>
      parseEnv(schema, { ...validSource, DATABASE_URL: 'mysql://localhost/vigie' }),
    ).toThrow(EnvValidationError);
  });
});

describe('optionalEnv / booleanEnv', () => {
  const flags = z.object({
    TOKEN: optionalEnv(z.string().min(10)),
    ENABLED: booleanEnv(false),
  });

  it('treats empty values as unset and applies boolean defaults', () => {
    expect(parseEnv(flags, { TOKEN: '' })).toEqual({ TOKEN: undefined, ENABLED: false });
  });

  it('still validates provided values', () => {
    expect(() => parseEnv(flags, { TOKEN: 'short' })).toThrow(EnvValidationError);
    expect(() => parseEnv(flags, { ENABLED: 'yes' })).toThrow(EnvValidationError);
    expect(parseEnv(flags, { TOKEN: '0123456789', ENABLED: 'true' })).toEqual({
      TOKEN: '0123456789',
      ENABLED: true,
    });
  });
});

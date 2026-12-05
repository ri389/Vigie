import { describe, expect, it } from 'vitest';
import { monitorConfigSchema, type MonitorConfigInput } from './config';

const valid: MonitorConfigInput = {
  name: 'Portfolio',
  url: 'https://example.com',
  intervalSeconds: 60,
  timeoutMs: 10_000,
};

function errorPaths(input: unknown): string[] {
  const result = monitorConfigSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
}

describe('monitorConfigSchema', () => {
  it('applies defaults', () => {
    expect(monitorConfigSchema.parse(valid)).toEqual({
      ...valid,
      method: 'GET',
      expectedStatus: 200,
      keyword: null,
      failureThreshold: 3,
    });
  });

  it('trims the name and turns an empty keyword into null', () => {
    const config = monitorConfigSchema.parse({ ...valid, name: '  API  ', keyword: '   ' });
    expect(config.name).toBe('API');
    expect(config.keyword).toBeNull();
  });

  it('accepts the interval bounds (30 s to 10 min)', () => {
    expect(errorPaths({ ...valid, intervalSeconds: 30, timeoutMs: 29_000 })).toEqual([]);
    expect(errorPaths({ ...valid, intervalSeconds: 600 })).toEqual([]);
    expect(errorPaths({ ...valid, intervalSeconds: 29 })).toContain('intervalSeconds');
    expect(errorPaths({ ...valid, intervalSeconds: 601 })).toContain('intervalSeconds');
  });

  it('requires the timeout to be shorter than the interval', () => {
    expect(errorPaths({ ...valid, intervalSeconds: 30, timeoutMs: 30_000 })).toEqual(['timeoutMs']);
  });

  it('only accepts http and https URLs', () => {
    expect(errorPaths({ ...valid, url: 'http://localhost:3000/health' })).toEqual([]);
    expect(errorPaths({ ...valid, url: 'ftp://example.com' })).toContain('url');
    expect(errorPaths({ ...valid, url: 'not a url' })).toContain('url');
  });

  it('validates expected status codes and the failure threshold', () => {
    expect(errorPaths({ ...valid, expectedStatus: 99 })).toContain('expectedStatus');
    expect(errorPaths({ ...valid, expectedStatus: 204 })).toEqual([]);
    expect(errorPaths({ ...valid, failureThreshold: 0 })).toContain('failureThreshold');
    expect(errorPaths({ ...valid, failureThreshold: 11 })).toContain('failureThreshold');
  });

  it('rejects a keyword with a HEAD request', () => {
    expect(errorPaths({ ...valid, method: 'HEAD', keyword: 'ok' })).toEqual(['keyword']);
    expect(errorPaths({ ...valid, method: 'HEAD' })).toEqual([]);
  });
});

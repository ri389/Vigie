import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_BODY_BYTES, runHttpCheck, type HttpCheckConfig } from './http-checker';

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    switch (url.pathname) {
      case '/ok':
        res.writeHead(200, { 'content-type': 'text/html' }).end('<h1>All systems go</h1>');
        return;
      case '/error':
        res.writeHead(500).end('boom');
        return;
      case '/no-content':
        res.writeHead(204).end();
        return;
      case '/slow':
        setTimeout(() => res.writeHead(200).end('late'), 2_000);
        return;
      case '/slow-body':
        res.writeHead(200);
        res.write('start');
        setTimeout(() => res.end('end of body'), 2_000);
        return;
      case '/redirect':
        res.writeHead(302, { location: '/ok' }).end();
        return;
      case '/chunked-keyword':
        // The keyword is split across two chunks.
        res.writeHead(200);
        res.write('...status: oper');
        setTimeout(() => res.end('ational...'), 20);
        return;
      case '/huge':
        // Keyword placed after the read limit.
        res.writeHead(200);
        res.end('x'.repeat(MAX_BODY_BYTES + 10) + 'needle');
        return;
      case '/echo-method':
        res.writeHead(200).end(req.method === 'HEAD' ? undefined : req.method);
        return;
      default:
        res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

function config(path: string, overrides: Partial<HttpCheckConfig> = {}): HttpCheckConfig {
  return {
    url: `${baseUrl}${path}`,
    method: 'GET',
    timeoutMs: 1_000,
    expectedStatus: 200,
    keyword: null,
    ...overrides,
  };
}

describe('runHttpCheck', () => {
  it('reports UP with status code and response time', async () => {
    const checkedAt = new Date('2026-01-01T00:00:00Z');
    const result = await runHttpCheck(config('/ok'), () => checkedAt);
    expect(result).toMatchObject({ status: 'UP', statusCode: 200, checkedAt });
    expect(result.responseTimeMs).toBeGreaterThanOrEqual(0);
  });

  it('reports an unexpected status code', async () => {
    const result = await runHttpCheck(config('/error'));
    expect(result).toMatchObject({
      status: 'DOWN',
      statusCode: 500,
      errorKind: 'UNEXPECTED_STATUS',
      errorMessage: 'Expected HTTP 200, got 500',
    });
    expect(result.responseTimeMs).not.toBeNull();
  });

  it('accepts a non-200 expected status', async () => {
    const result = await runHttpCheck(config('/no-content', { expectedStatus: 204 }));
    expect(result.status).toBe('UP');
  });

  it('follows redirects', async () => {
    expect((await runHttpCheck(config('/redirect'))).status).toBe('UP');
  });

  it('times out when no response arrives in time', async () => {
    const result = await runHttpCheck(config('/slow', { timeoutMs: 200 }));
    expect(result).toMatchObject({
      status: 'DOWN',
      statusCode: null,
      responseTimeMs: null,
      errorKind: 'TIMEOUT',
      errorMessage: 'No response within 200 ms',
    });
  });

  it('times out while reading the body for a keyword', async () => {
    const result = await runHttpCheck(
      config('/slow-body', { timeoutMs: 300, keyword: 'end of body' }),
    );
    expect(result).toMatchObject({ status: 'DOWN', statusCode: 200, errorKind: 'TIMEOUT' });
  });

  it('finds a keyword in the body', async () => {
    const result = await runHttpCheck(config('/ok', { keyword: 'systems go' }));
    expect(result.status).toBe('UP');
  });

  it('finds a keyword split across chunks', async () => {
    const result = await runHttpCheck(config('/chunked-keyword', { keyword: 'operational' }));
    expect(result.status).toBe('UP');
  });

  it('reports a missing keyword', async () => {
    const result = await runHttpCheck(config('/ok', { keyword: 'maintenance' }));
    expect(result).toMatchObject({
      status: 'DOWN',
      statusCode: 200,
      errorKind: 'KEYWORD_MISSING',
      errorMessage: 'Keyword "maintenance" not found in the response',
    });
  });

  it('does not read beyond the body size limit', async () => {
    const result = await runHttpCheck(config('/huge', { keyword: 'needle', timeoutMs: 5_000 }));
    expect(result).toMatchObject({ status: 'DOWN', errorKind: 'KEYWORD_MISSING' });
  });

  it('uses the configured method', async () => {
    expect(
      (await runHttpCheck(config('/echo-method', { keyword: 'POST', method: 'POST' }))).status,
    ).toBe('UP');
    expect((await runHttpCheck(config('/echo-method', { method: 'HEAD' }))).status).toBe('UP');
  });

  it('classifies a refused connection', async () => {
    // Bind then release a port so nothing listens on it.
    const probe = createServer();
    await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
    const { port } = probe.address() as AddressInfo;
    await new Promise((resolve) => probe.close(resolve));

    const result = await runHttpCheck({ ...config('/'), url: `http://127.0.0.1:${String(port)}/` });
    expect(result).toMatchObject({ status: 'DOWN', errorKind: 'CONNECTION', statusCode: null });
  });

  it('classifies an unresolvable host', async () => {
    // The .invalid TLD is reserved and never resolves (RFC 2606).
    const result = await runHttpCheck({
      ...config('/'),
      url: 'http://vigie-test.invalid/',
      timeoutMs: 5_000,
    });
    expect(result).toMatchObject({ status: 'DOWN', errorKind: 'DNS' });
  });
});

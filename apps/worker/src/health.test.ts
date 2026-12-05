import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { startHealthServer } from './health';

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise((resolve) => s.close(resolve))));
});

async function start(probes: Parameters<typeof startHealthServer>[1]): Promise<string> {
  const server = await startHealthServer(0, probes);
  servers.push(server);
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

describe('startHealthServer', () => {
  it('answers 200 when every probe succeeds', async () => {
    const url = await start({ database: () => Promise.resolve(), redis: () => Promise.resolve() });
    const response = await fetch(`${url}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: 'ok',
      checks: { database: 'ok', redis: 'ok' },
    });
  });

  it('answers 503 and names the failing probe', async () => {
    const url = await start({
      database: () => Promise.resolve(),
      redis: () => Promise.reject(new Error('down')),
    });
    const response = await fetch(`${url}/health`);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: 'error',
      checks: { database: 'ok', redis: 'error' },
    });
  });

  it('rejects when the port is already in use', async () => {
    const url = await start({});
    const port = Number(new URL(url).port);
    await expect(startHealthServer(port, {})).rejects.toThrow(/EADDRINUSE/);
  });

  it('returns 404 for other paths', async () => {
    const url = await start({});
    expect((await fetch(`${url}/other`)).status).toBe(404);
  });
});

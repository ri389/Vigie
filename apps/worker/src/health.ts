import { createServer, type Server } from 'node:http';

export type HealthProbe = () => Promise<void>;

/**
 * Minimal HTTP health endpoint: GET /health answers 200 when every probe
 * succeeds, 503 otherwise. Used by the Docker healthcheck.
 */
export async function startHealthServer(
  port: number,
  probes: Record<string, HealthProbe>,
): Promise<Server> {
  const server = createServer((req, res) => {
    if (req.url !== '/health') {
      res.writeHead(404).end();
      return;
    }
    void Promise.all(
      Object.entries(probes).map(async ([name, probe]) => {
        try {
          await probe();
          return [name, 'ok'] as const;
        } catch {
          return [name, 'error'] as const;
        }
      }),
    ).then((results) => {
      const checks = Object.fromEntries(results);
      const healthy = results.every(([, state]) => state === 'ok');
      res
        .writeHead(healthy ? 200 : 503, { 'content-type': 'application/json' })
        .end(JSON.stringify({ status: healthy ? 'ok' : 'error', checks }));
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => {
      server.off('error', reject);
      resolve();
    });
  });
  return server;
}

import { getDb } from '@/server/db';

export const dynamic = 'force-dynamic';

/** Liveness and database readiness, used by the Docker healthcheck. */
export async function GET(): Promise<Response> {
  try {
    await getDb().$queryRaw`SELECT 1`;
    return Response.json({ status: 'ok' });
  } catch {
    return Response.json({ status: 'error', checks: { database: 'error' } }, { status: 503 });
  }
}

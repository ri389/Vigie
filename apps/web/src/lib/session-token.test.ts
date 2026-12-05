import { describe, expect, it } from 'vitest';
import { SESSION_TTL_SECONDS, signSession, verifySession } from './session-token';

const secret = 'a'.repeat(32);
const claims = { adminId: 'admin-1', email: 'admin@example.com' };

describe('session tokens', () => {
  it('round-trips the claims', async () => {
    const token = await signSession(claims, secret);
    expect(await verifySession(token, secret)).toEqual(claims);
  });

  it('rejects a token signed with another secret', async () => {
    const token = await signSession(claims, 'b'.repeat(32));
    expect(await verifySession(token, secret)).toBeNull();
  });

  it('rejects an expired token', async () => {
    const issued = new Date('2026-01-01T00:00:00Z');
    const token = await signSession(claims, secret, issued);
    const later = new Date(issued.getTime() + (SESSION_TTL_SECONDS + 1) * 1000);
    expect(await verifySession(token, secret, issued)).toEqual(claims);
    expect(await verifySession(token, secret, later)).toBeNull();
  });

  it('rejects missing or malformed tokens', async () => {
    expect(await verifySession(undefined, secret)).toBeNull();
    expect(await verifySession('not.a.token', secret)).toBeNull();
  });

  it('rejects a tampered payload', async () => {
    const [header, , signature] = (await signSession(claims, secret)).split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'someone-else', email: 'x@y.z' })).toString(
      'base64url',
    );
    expect(await verifySession(`${header ?? ''}.${forged}.${signature ?? ''}`, secret)).toBeNull();
  });
});

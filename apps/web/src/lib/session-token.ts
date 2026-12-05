import { SignJWT, jwtVerify } from 'jose';

/** Session token logic, free of Next.js APIs so the proxy and tests can use it. */
export const SESSION_COOKIE = 'vigie_session';
export const SESSION_TTL_SECONDS = 7 * 24 * 3600;

export interface SessionClaims {
  adminId: string;
  email: string;
}

function key(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

export async function signSession(
  claims: SessionClaims,
  secret: string,
  now = new Date(),
): Promise<string> {
  const issuedAt = Math.floor(now.getTime() / 1000);
  return new SignJWT({ email: claims.email })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.adminId)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + SESSION_TTL_SECONDS)
    .sign(key(secret));
}

/** Returns the claims of a valid, unexpired token, or null. Never throws. */
export async function verifySession(
  token: string | undefined,
  secret: string,
  now = new Date(),
): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(secret), {
      algorithms: ['HS256'],
      currentDate: now,
    });
    if (typeof payload.sub !== 'string' || typeof payload.email !== 'string') return null;
    return { adminId: payload.sub, email: payload.email };
  } catch {
    return null;
  }
}

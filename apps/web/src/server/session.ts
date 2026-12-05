import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  signSession,
  verifySession,
  type SessionClaims,
} from '@/lib/session-token';
import { getEnv } from './env';

function secureCookies(): boolean {
  return getEnv().PUBLIC_BASE_URL?.startsWith('https://') ?? false;
}

export async function createSession(claims: SessionClaims): Promise<void> {
  const token = await signSession(claims, getEnv().SESSION_SECRET);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: secureCookies(),
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function deleteSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function getSession(): Promise<SessionClaims | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return verifySession(token, getEnv().SESSION_SECRET);
}

/**
 * Guards every admin page and server action. The proxy already redirects
 * anonymous visitors, but server actions can be called directly: each one
 * checks again.
 */
export async function requireAdmin(): Promise<SessionClaims> {
  const session = await getSession();
  if (!session) redirect('/login');
  return session;
}

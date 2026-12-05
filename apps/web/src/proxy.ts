import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, verifySession } from '@/lib/session-token';

/**
 * Sends anonymous visitors of the admin area to the login page. Pages and
 * server actions still verify the session themselves (defense in depth).
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const secret = process.env.SESSION_SECRET ?? '';
  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value, secret);
  if (session) return NextResponse.next();

  const login = new URL('/login', request.url);
  login.searchParams.set('next', request.nextUrl.pathname);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ['/admin/:path*'],
};

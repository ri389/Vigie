/**
 * Only allows redirects to the admin area of this site, so a crafted login link
 * (/login?next=https://evil.example) cannot send someone elsewhere after login.
 */
export function safeAdminRedirect(next: unknown): string {
  if (typeof next !== 'string') return '/admin';
  if (!next.startsWith('/admin') || next.startsWith('//') || next.includes('\\')) return '/admin';
  return next;
}

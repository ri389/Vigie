import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { requireAdmin } from '@/server/session';
import { getEnv } from '@/server/env';
import { logout } from '../login/actions';

export const metadata: Metadata = {
  title: { default: 'Admin', template: '%s · Vigie admin' },
  robots: { index: false },
};

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await requireAdmin();
  const statusPage = getEnv().DEFAULT_STATUS_PAGE;

  return (
    <div className="mx-auto max-w-5xl px-5 sm:px-8">
      <header className="border-rule flex flex-wrap items-center gap-x-8 gap-y-3 border-b py-4">
        <Link href="/admin" className="font-expanded text-xl font-semibold tracking-[-0.03em]">
          Vigie
        </Link>
        <nav aria-label="Admin" className="flex flex-1 gap-6 text-sm">
          <Link href="/admin" className="hover:underline">
            Monitors
          </Link>
          <Link href="/admin/channels" className="hover:underline">
            Alert channels
          </Link>
          {statusPage && (
            <Link href={`/status/${statusPage}`} className="hover:underline">
              Status page
            </Link>
          )}
        </nav>
        <form action={logout} className="flex items-center gap-3 text-sm">
          <span className="text-muted hidden sm:inline">{session.email}</span>
          <button type="submit" className="link">
            Sign out
          </button>
        </form>
      </header>
      <main className="py-10">{children}</main>
    </div>
  );
}

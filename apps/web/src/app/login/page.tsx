import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { safeAdminRedirect } from '@/lib/safe-redirect';
import { getSession } from '@/server/session';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Connexion', robots: { index: false } };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = safeAdminRedirect((await searchParams).next);
  if (await getSession()) redirect(next);

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-16">
      <p className="font-expanded text-3xl font-semibold tracking-[-0.03em]">Vigie</p>
      <h1 className="text-muted mt-2">Connectez-vous pour gérer vos moniteurs.</h1>
      <LoginForm next={next} />
    </main>
  );
}

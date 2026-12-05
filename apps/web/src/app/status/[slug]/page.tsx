import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { StatusPage } from '@/components/status/status-page';
import { INCIDENT_LOOKBACK_DAYS, loadStatusPage } from '@/server/status-page';

// Rendered on the server and cached for a minute: visitors never hit the
// database directly, and the page needs no JavaScript.
export const revalidate = 60;

// No page is built ahead of time (that would need the database at build time):
// each one is generated on its first visit, then served from the cache (ISR).
export const dynamicParams = true;
export function generateStaticParams(): { slug: string }[] {
  return [];
}

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const view = await loadStatusPage((await params).slug);
  if (!view) return { title: 'Page de statut introuvable' };
  return {
    title: view.title,
    description: `${view.overall.headline} ${view.description ?? ''}`.trim(),
  };
}

export default async function StatusPageRoute({ params }: Props) {
  const view = await loadStatusPage((await params).slug);
  if (!view) notFound();
  return (
    <>
      {/* Auto-refresh without JavaScript. */}
      <meta httpEquiv="refresh" content="60" />
      <StatusPage view={view} lookbackDays={INCIDENT_LOOKBACK_DAYS} />
    </>
  );
}

import { redirect } from 'next/navigation';
import { getEnv } from '@/server/env';

// Reads runtime configuration: never prerender at build time.
export const dynamic = 'force-dynamic';

export default function Home() {
  const slug = getEnv().DEFAULT_STATUS_PAGE;
  redirect(slug ? `/status/${slug}` : '/admin');
}

import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-24 sm:px-8">
      <h1 className="font-expanded text-4xl font-semibold tracking-[-0.03em]">
        This page does not exist.
      </h1>
      <p className="text-muted mt-4">Check the address, or go back to the home page.</p>
      <Link href="/" className="mt-8 inline-block font-semibold underline underline-offset-4">
        Go to the home page
      </Link>
    </main>
  );
}

import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-24 sm:px-8">
      <h1 className="font-expanded text-4xl font-semibold tracking-[-0.03em]">
        Cette page n’existe pas.
      </h1>
      <p className="text-muted mt-4">Vérifiez l’adresse, ou revenez à l’accueil.</p>
      <Link href="/" className="mt-8 inline-block font-semibold underline underline-offset-4">
        Retour à l’accueil
      </Link>
    </main>
  );
}

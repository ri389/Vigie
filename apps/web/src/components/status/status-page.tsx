import type { StatusPageView } from '@/lib/status-view';
import { IncidentTimeline } from './incident-timeline';
import { ServiceList } from './service-list';
import { StatusHeadline } from './status-headline';

export function StatusPage({ view, lookbackDays }: { view: StatusPageView; lookbackDays: number }) {
  return (
    <div className="mx-auto max-w-3xl px-5 sm:px-8">
      <header className="border-rule flex items-baseline justify-between gap-4 border-b py-5">
        <p className="font-semibold">{view.title}</p>
        {view.description && (
          <p className="text-muted hidden max-w-[45ch] text-right text-sm sm:block">
            {view.description}
          </p>
        )}
      </header>

      <main>
        <StatusHeadline overall={view.overall} generatedAt={view.generatedAt} />
        <ServiceList services={view.services} />
        <IncidentTimeline incidents={view.incidents} lookbackDays={lookbackDays} />
      </main>

      <footer className="text-muted border-rule mt-20 border-t py-8 text-sm">
        <p>
          Heures en UTC. Surveillance assurée par{' '}
          <span className="text-ink font-semibold">Vigie</span>.
        </p>
      </footer>
    </div>
  );
}

import { ERROR_KIND_LABELS, formatUptime, uptimeRatio } from '@vigie/core';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ResponseChart } from '@/components/admin/response-chart';
import { StateBadge } from '@/components/admin/state-badge';
import { formatDateTime, formatDuration, formatMs } from '@/lib/format';
import { CHART_RANGES, getMonitorDetail, parseChartRange } from '@/server/admin-queries';
import { getDb } from '@/server/db';
import { removeMonitor, setMonitorPaused } from '../actions';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ range?: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const monitor = await getDb().monitor.findUnique({
    where: { id: (await params).id },
    select: { name: true },
  });
  return { title: monitor?.name ?? 'Moniteur' };
}

function intervalLabel(seconds: number): string {
  return seconds < 60 ? `${String(seconds)} s` : `${String(seconds / 60)} min`;
}

export default async function MonitorDetailPage({ params, searchParams }: Props) {
  const { id } = await params;
  const range = parseChartRange((await searchParams).range);
  const detail = await getMonitorDetail(id, range);
  if (!detail) notFound();
  const { monitor, stats, series, incidents, recentChecks } = detail;
  const paused = monitor.status === 'PAUSED';

  return (
    <>
      <Link href="/admin" className="text-muted text-sm hover:underline">
        Tous les moniteurs
      </Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-expanded text-3xl font-semibold tracking-[-0.03em]">
            {monitor.name}
          </h1>
          <p className="text-muted mt-1 break-all">
            {monitor.method} {monitor.url}
          </p>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <StateBadge status={monitor.status} />
            <span className="text-muted">
              Intervalle : {intervalLabel(monitor.intervalSeconds)}
            </span>
            <span className="text-muted">HTTP {monitor.expectedStatus} attendu</span>
            {monitor.keyword && <span className="text-muted">Mot-clé « {monitor.keyword} »</span>}
            <span className="text-muted">
              Alerte après {monitor.failureThreshold} échec
              {monitor.failureThreshold > 1 ? 's' : ''}
            </span>
          </div>
        </div>
        <div className="flex gap-3">
          <Link href={`/admin/monitors/${monitor.id}/edit`} className="btn-secondary">
            Modifier
          </Link>
          <form action={setMonitorPaused.bind(null, monitor.id, !paused)}>
            <button type="submit" className="btn-secondary">
              {paused ? 'Reprendre la surveillance' : 'Mettre en pause'}
            </button>
          </form>
        </div>
      </div>

      <section aria-labelledby="stats-heading" className="mt-10">
        <h2 id="stats-heading" className="sr-only">
          Statistiques
        </h2>
        <dl className="border-rule grid grid-cols-2 border-t sm:grid-cols-3">
          {(['24h', '7d', '30d'] as const).map((window) => {
            const s = stats?.[window];
            return (
              <div key={window} className="border-rule border-b py-4 pr-4">
                <dt className="text-muted text-sm">{CHART_RANGES[window].label}</dt>
                <dd className="tabular mt-1 text-2xl font-semibold">
                  {formatUptime(s ? uptimeRatio(s) : null)}
                </dd>
                <dd className="text-muted tabular text-sm">
                  {formatMs(s?.avgResponseMs ?? null)} en moyenne, p95{' '}
                  {formatMs(s?.p95ResponseMs ?? null)}
                </dd>
              </div>
            );
          })}
        </dl>
      </section>

      <section aria-labelledby="chart-heading" className="mt-12">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <h2 id="chart-heading" className="text-lg font-semibold">
            Temps de réponse
          </h2>
          <nav aria-label="Période" className="flex gap-4 text-sm">
            {(Object.keys(CHART_RANGES) as (keyof typeof CHART_RANGES)[]).map((key) => (
              <Link
                key={key}
                href={`?range=${key}`}
                aria-current={key === range ? 'page' : undefined}
                className={
                  key === range
                    ? 'font-semibold underline underline-offset-4'
                    : 'text-muted hover:text-ink'
                }
                scroll={false}
              >
                {CHART_RANGES[key].label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="mt-4">
          <ResponseChart
            points={series.map((p) => ({
              at: p.bucketStart,
              avg: p.avgResponseMs,
              p95: p.p95ResponseMs,
            }))}
            from={detail.from}
            to={detail.to}
            xTicks={CHART_RANGES[range].xTicks}
            label={`Temps de réponse de ${monitor.name}, ${CHART_RANGES[range].label}`}
          />
        </div>
      </section>

      <div className="mt-12 grid gap-12 lg:grid-cols-2">
        <section aria-labelledby="incidents-heading">
          <h2 id="incidents-heading" className="text-lg font-semibold">
            Incidents
          </h2>
          {incidents.length === 0 ? (
            <p className="text-muted mt-3 text-sm">Aucun incident enregistré.</p>
          ) : (
            <ul className="mt-3 text-sm">
              {incidents.map((incident) => (
                <li key={incident.id} className="border-rule border-t py-2.5">
                  <p className="font-medium">
                    {formatDateTime(incident.startedAt)}{' '}
                    <span className="text-muted font-normal">
                      {incident.resolvedAt
                        ? `${incident.resolutionReason === 'MONITOR_PAUSED' ? 'clos par la mise en pause' : 'résolu'} après ${formatDuration(incident.resolvedAt.getTime() - incident.startedAt.getTime())}`
                        : 'en cours'}
                    </span>
                  </p>
                  {incident.errorKind && (
                    <p className="text-muted">
                      {ERROR_KIND_LABELS[incident.errorKind]}
                      {incident.errorMessage && ` : ${incident.errorMessage}`}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="checks-heading">
          <h2 id="checks-heading" className="text-lg font-semibold">
            Dernières vérifications
          </h2>
          {recentChecks.length === 0 ? (
            <p className="text-muted mt-3 text-sm">
              {paused
                ? 'La surveillance est en pause.'
                : 'La première vérification aura lieu dans l’intervalle configuré.'}
            </p>
          ) : (
            <table className="tabular mt-3 w-full text-left text-sm">
              <tbody>
                {recentChecks.map((check) => (
                  <tr key={String(check.id)} className="border-rule border-t align-top">
                    <td className="text-muted py-2 pr-3 whitespace-nowrap">
                      {formatDateTime(check.checkedAt)}
                    </td>
                    <td
                      className={`py-2 pr-3 font-medium ${check.status === 'UP' ? 'text-up' : 'text-down'}`}
                    >
                      {check.status === 'UP' ? 'OK' : 'Échec'}
                    </td>
                    <td className="py-2 pr-3">{check.statusCode ?? '—'}</td>
                    <td className="py-2">
                      {check.status === 'UP'
                        ? formatMs(check.responseTimeMs)
                        : (check.errorMessage ?? '')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <section aria-labelledby="danger-heading" className="border-rule mt-16 border-t pt-8">
        <h2 id="danger-heading" className="text-lg font-semibold">
          Supprimer le moniteur
        </h2>
        <p className="text-muted mt-1 text-sm">
          La suppression efface son historique, ses statistiques et ses incidents. Cette action est
          irréversible.
        </p>
        <details className="mt-4">
          <summary className="btn-secondary cursor-pointer list-none">
            Supprimer ce moniteur
          </summary>
          <form
            action={removeMonitor.bind(null, monitor.id)}
            className="mt-4 flex flex-wrap items-center gap-4"
          >
            <p className="text-sm font-medium">Supprimer {monitor.name} et tout son historique ?</p>
            <button type="submit" className="btn-danger">
              Supprimer définitivement
            </button>
          </form>
        </details>
      </section>
    </>
  );
}

import { formatUptime, uptimeRatio } from '@vigie/core';
import Link from 'next/link';
import { StateBadge } from '@/components/admin/state-badge';
import { formatDateTime, formatMs } from '@/lib/format';
import { listMonitors } from '@/server/admin-queries';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Moniteurs' };

export default async function MonitorsPage() {
  const monitors = await listMonitors();

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-expanded text-3xl font-semibold tracking-[-0.03em]">Moniteurs</h1>
        <Link href="/admin/monitors/new" className="btn-primary">
          Ajouter un moniteur
        </Link>
      </div>

      {monitors.length === 0 ? (
        <p className="text-muted border-rule mt-8 border-t py-8">
          Aucun moniteur pour l’instant. Ajoutez-en un pour surveiller un site ou une API.
        </p>
      ) : (
        <div className="mt-8 overflow-x-auto">
          <table className="tabular w-full min-w-[44rem] text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th scope="col" className="py-2 pr-4 font-normal">
                  Moniteur
                </th>
                <th scope="col" className="py-2 pr-4 font-normal">
                  État
                </th>
                <th scope="col" className="py-2 pr-4 font-normal">
                  Disponibilité 24 h
                </th>
                <th scope="col" className="py-2 pr-4 font-normal">
                  Réponse moyenne 24 h
                </th>
                <th scope="col" className="py-2 font-normal">
                  Dernière vérification
                </th>
              </tr>
            </thead>
            <tbody>
              {monitors.map((monitor) => {
                const day = monitor.stats?.['24h'];
                return (
                  <tr key={monitor.id} className="border-rule border-t">
                    <td className="py-3 pr-4">
                      <Link
                        href={`/admin/monitors/${monitor.id}`}
                        className="font-semibold hover:underline"
                      >
                        {monitor.name}
                      </Link>
                      <p className="text-muted max-w-[28ch] truncate">{monitor.url}</p>
                    </td>
                    <td className="py-3 pr-4">
                      <StateBadge status={monitor.status} />
                    </td>
                    <td className="py-3 pr-4">{formatUptime(day ? uptimeRatio(day) : null)}</td>
                    <td className="py-3 pr-4">{formatMs(day?.avgResponseMs ?? null)}</td>
                    <td className="text-muted py-3">
                      {monitor.lastCheckedAt ? formatDateTime(monitor.lastCheckedAt) : 'Jamais'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

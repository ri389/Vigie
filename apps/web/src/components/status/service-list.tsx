import { formatUptime } from '@vigie/core';
import { formatMs } from '@/lib/format';
import { serviceStateLabel, type ServiceView } from '@/lib/status-view';
import { HistoryBar } from './history-bar';
import { SERVICE_SIGNAL } from './signal';

const WINDOWS = [
  ['24h', '24 dernières heures'],
  ['7d', '7 derniers jours'],
  ['30d', '30 derniers jours'],
] as const;

function ServiceRow({ service }: { service: ServiceView }) {
  return (
    <li className="border-rule border-t py-7">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 className="text-lg font-semibold">{service.name}</h3>
        <p className="tabular text-muted text-sm">
          <span className="text-ink font-medium">{formatUptime(service.uptime90d)}</span> de
          disponibilité sur 90 jours
        </p>
      </div>
      <p className="mt-1 mb-4 flex items-center gap-2 text-sm">
        <span
          aria-hidden="true"
          className={`size-2 rounded-full ${SERVICE_SIGNAL[service.state]}`}
        />
        {serviceStateLabel(service.state)}
      </p>

      <HistoryBar history={service.history} />

      <details className="group mt-4">
        <summary className="text-muted hover:text-ink w-fit cursor-pointer text-sm select-none">
          Disponibilité et temps de réponse
        </summary>
        <div className="mt-3 overflow-x-auto">
          <table className="tabular w-full min-w-[28rem] text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th scope="col" className="py-1.5 pr-4 font-normal">
                  Période
                </th>
                <th scope="col" className="py-1.5 pr-4 font-normal">
                  Disponibilité
                </th>
                <th scope="col" className="py-1.5 pr-4 font-normal">
                  Réponse moyenne
                </th>
                <th scope="col" className="py-1.5 font-normal">
                  95e centile
                </th>
              </tr>
            </thead>
            <tbody>
              {WINDOWS.map(([key, label]) => {
                const window = service.windows[key];
                return (
                  <tr key={key} className="border-rule border-t">
                    <th scope="row" className="py-1.5 pr-4 font-normal">
                      {label}
                    </th>
                    <td className="py-1.5 pr-4">{formatUptime(window.uptime)}</td>
                    <td className="py-1.5 pr-4">{formatMs(window.avgResponseMs)}</td>
                    <td className="py-1.5">{formatMs(window.p95ResponseMs)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </details>
    </li>
  );
}

export function ServiceList({ services }: { services: readonly ServiceView[] }) {
  return (
    <section aria-labelledby="services-heading">
      <h2 id="services-heading" className="sr-only">
        Services
      </h2>
      {services.length === 0 ? (
        <p className="border-rule text-muted border-t py-7">
          Cette page n’affiche encore aucun service.
        </p>
      ) : (
        <ul className="border-rule border-b">
          {services.map((service) => (
            <ServiceRow key={service.id} service={service} />
          ))}
        </ul>
      )}
    </section>
  );
}

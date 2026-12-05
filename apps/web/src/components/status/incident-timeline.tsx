import { formatDayKey, formatDuration, formatTime } from '@/lib/format';
import { groupIncidentsByDay, type IncidentView } from '@/lib/status-view';

function IncidentEntry({ incident }: { incident: IncidentView }) {
  const ongoing = incident.resolvedAt === null;
  return (
    <li className="relative pb-6 pl-6 last:pb-0">
      <span
        aria-hidden="true"
        className={`ring-fog absolute top-1.5 -left-[5px] size-[9px] rounded-full ring-4 ${ongoing ? 'bg-down' : 'bg-muted'}`}
      />
      <p className="font-semibold">
        {incident.serviceName}{' '}
        <span className="font-normal">
          {ongoing
            ? `est en panne depuis ${formatDuration(incident.durationMs)}`
            : `a été en panne pendant ${formatDuration(incident.durationMs)}`}
        </span>
      </p>
      <p className="text-muted tabular mt-0.5 text-sm">
        {ongoing
          ? `Depuis ${formatTime(incident.startedAt)}`
          : `De ${formatTime(incident.startedAt)} à ${formatTime(incident.resolvedAt ?? incident.startedAt)}`}
        {incident.cause && <>. {incident.cause}</>}
      </p>
    </li>
  );
}

export function IncidentTimeline({
  incidents,
  lookbackDays,
}: {
  incidents: readonly IncidentView[];
  lookbackDays: number;
}) {
  return (
    <section aria-labelledby="incidents-heading" className="mt-16">
      <h2
        id="incidents-heading"
        className="font-expanded text-2xl font-semibold tracking-[-0.02em]"
      >
        Incidents
      </h2>
      {incidents.length === 0 ? (
        <p className="text-muted mt-4">Aucun incident ces {lookbackDays} derniers jours.</p>
      ) : (
        <div className="mt-6 space-y-8">
          {groupIncidentsByDay(incidents).map(([day, list]) => (
            <div key={day}>
              <h3 className="text-muted mb-3 text-sm first-letter:uppercase">
                {formatDayKey(day)}
              </h3>
              <ol className="border-rule ml-1 border-l">
                {list.map((incident) => (
                  <IncidentEntry key={incident.id} incident={incident} />
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

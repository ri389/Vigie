import type { HistoryDay } from '@vigie/core';
import { formatUptime } from '@vigie/core';
import { formatShortDayKey, plural } from '@/lib/format';
import { DAY_SIGNAL } from './signal';

function describe(history: readonly HistoryDay[]): string {
  const count = (health: HistoryDay['health']) => history.filter((d) => d.health === health).length;
  const parts = [
    plural(count('OPERATIONAL'), 'jour opérationnel', 'jours opérationnels'),
    plural(count('DEGRADED'), 'dégradé'),
    `${String(count('OUTAGE'))} avec une panne`,
    `${String(count('NO_DATA'))} sans données`,
  ];
  return `${String(history.length)} derniers jours : ${parts.join(', ')}.`;
}

function tooltip(day: HistoryDay): string {
  return day.uptime === null
    ? `${formatShortDayKey(day.day)} : aucune donnée`
    : `${formatShortDayKey(day.day)} : ${formatUptime(day.uptime)} de disponibilité`;
}

/**
 * One tick per day. Hover details are pure CSS, so the bar works without
 * JavaScript; screen readers get a one-sentence summary instead of 90 items.
 */
export function HistoryBar({ history }: { history: readonly HistoryDay[] }) {
  return (
    <div>
      <div
        role="img"
        aria-label={describe(history)}
        className="flex h-9 items-stretch gap-px sm:gap-[3px]"
      >
        {history.map((day) => (
          <div key={day.day} className="tick">
            <i className={DAY_SIGNAL[day.health]} />
            <span>{tooltip(day)}</span>
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="text-muted mt-2 flex justify-between text-xs">
        <span>Il y a {history.length} jours</span>
        <span>Aujourd’hui</span>
      </div>
    </div>
  );
}

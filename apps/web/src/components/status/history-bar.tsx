import type { HistoryDay } from '@vigie/core';
import { formatUptime } from '@vigie/core';
import { formatDayKey } from '@/lib/format';
import { DAY_SIGNAL } from './signal';

function describe(history: readonly HistoryDay[]): string {
  const count = (health: HistoryDay['health']) => history.filter((d) => d.health === health).length;
  const parts = [
    `${String(count('OPERATIONAL'))} days operational`,
    `${String(count('DEGRADED'))} degraded`,
    `${String(count('OUTAGE'))} with an outage`,
    `${String(count('NO_DATA'))} without data`,
  ];
  return `Last ${String(history.length)} days: ${parts.join(', ')}.`;
}

function tooltip(day: HistoryDay): string {
  return day.uptime === null
    ? `${formatDayKey(day.day)}: no data`
    : `${formatDayKey(day.day)}: ${formatUptime(day.uptime)} uptime`;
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
        <span>{history.length} days ago</span>
        <span>Today</span>
      </div>
    </div>
  );
}

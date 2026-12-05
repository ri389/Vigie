// The interface is in French. Times are shown in UTC: pages render on the
// server, which does not know the visitor's time zone.

const dateTime = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const time = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const day = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const shortDay = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const integer = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

/** "5 déc., 14:05 UTC". */
export function formatDateTime(date: Date): string {
  return `${dateTime.format(date)} UTC`;
}

/** "14:05 UTC". */
export function formatTime(date: Date): string {
  return `${time.format(date)} UTC`;
}

/** "samedi 5 décembre 2026" for a YYYY-MM-DD UTC day key. */
export function formatDayKey(dayKey: string): string {
  return day.format(new Date(`${dayKey}T00:00:00Z`));
}

/** "sam. 5 déc. 2026", for tight spaces such as tooltips. */
export function formatShortDayKey(dayKey: string): string {
  return shortDay.format(new Date(`${dayKey}T00:00:00Z`));
}

/** "12 min","2 h 5 min", "3 j 4 h". */
export function formatDuration(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${String(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 24)
    return rest === 0 ? `${String(hours)} h` : `${String(hours)} h ${String(rest)} min`;
  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  return restHours === 0 ? `${String(days)} j` : `${String(days)} j ${String(restHours)} h`;
}

/** "1 234 ms" (French thousands separator). */
export function formatMs(value: number | null): string {
  return value === null ? '—' : `${integer.format(value)} ms`;
}

/** Plural helper for French: "1 jour", "2 jours". */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${String(count)} ${count > 1 ? pluralForm : singular}`;
}

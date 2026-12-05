import { ERROR_KIND_LABELS, type ErrorKind } from '@vigie/core';

export interface AlertMessage {
  subject: string;
  text: string;
}

export interface IncidentAlertContext {
  event: 'OPENED' | 'RESOLVED';
  monitorName: string;
  monitorUrl: string;
  startedAt: Date;
  resolvedAt: Date | null;
  errorKind: ErrorKind | null;
  errorMessage: string | null;
  /** Public status page URL, when the monitor appears on one. */
  statusPageUrl: string | null;
}

/** "2026-01-01 14:05 UTC": alerts are read by humans, possibly in other time zones. */
export function formatUtc(date: Date): string {
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** Compact human duration (French units): "45 s", "12 min", "2 h 5 min", "3 j 4 h". */
export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  if (totalSeconds < 60) return `${String(totalSeconds)} s`;
  const totalMinutes = Math.floor(totalSeconds / 60);
  if (totalMinutes < 60) return `${String(totalMinutes)} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours < 24)
    return minutes === 0 ? `${String(hours)} h` : `${String(hours)} h ${String(minutes)} min`;
  const days = Math.floor(hours / 24);
  const remainingHours = hours % 24;
  return remainingHours === 0
    ? `${String(days)} j`
    : `${String(days)} j ${String(remainingHours)} h`;
}

/**
 * Plain-text alert in French, identical for email and Telegram (no markup to
 * escape).
 */
export function buildIncidentAlert(context: IncidentAlertContext): AlertMessage {
  const lines: string[] = [];
  let subject: string;

  if (context.event === 'OPENED') {
    subject = `[Vigie] EN PANNE : ${context.monitorName}`;
    lines.push(`🔴 ${context.monitorName} est en panne.`, '');
    lines.push(`URL : ${context.monitorUrl}`);
    lines.push(`Depuis : ${formatUtc(context.startedAt)}`);
    if (context.errorKind) {
      const detail = context.errorMessage ? ` (${context.errorMessage})` : '';
      lines.push(`Cause : ${ERROR_KIND_LABELS[context.errorKind]}${detail}`);
    }
  } else {
    subject = `[Vigie] RÉTABLI : ${context.monitorName}`;
    const resolvedAt = context.resolvedAt ?? context.startedAt;
    lines.push(`🟢 ${context.monitorName} fonctionne de nouveau.`, '');
    lines.push(`URL : ${context.monitorUrl}`);
    lines.push(`En panne du ${formatUtc(context.startedAt)} au ${formatUtc(resolvedAt)}`);
    lines.push(`Durée : ${formatDuration(resolvedAt.getTime() - context.startedAt.getTime())}`);
  }

  if (context.statusPageUrl) {
    lines.push('', `Page de statut : ${context.statusPageUrl}`);
  }
  return { subject, text: lines.join('\n') };
}

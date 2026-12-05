import type { ErrorKind } from '@vigie/core';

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

const ERROR_KIND_LABELS: Record<ErrorKind, string> = {
  TIMEOUT: 'Timeout',
  DNS: 'DNS resolution failed',
  CONNECTION: 'Connection failed',
  TLS: 'TLS/SSL error',
  UNEXPECTED_STATUS: 'Unexpected HTTP status',
  KEYWORD_MISSING: 'Expected keyword missing',
  UNKNOWN: 'Unknown error',
};

/** "2026-01-01 14:05 UTC": alerts are read by humans, possibly in other time zones. */
export function formatUtc(date: Date): string {
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** Compact human duration: "45 s", "12 min", "2 h 5 min", "3 d 4 h". */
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
    ? `${String(days)} d`
    : `${String(days)} d ${String(remainingHours)} h`;
}

/** Plain-text alert, identical for email and Telegram (no markup to escape). */
export function buildIncidentAlert(context: IncidentAlertContext): AlertMessage {
  const lines: string[] = [];
  let subject: string;

  if (context.event === 'OPENED') {
    subject = `[Vigie] DOWN: ${context.monitorName}`;
    lines.push(`🔴 ${context.monitorName} is down.`, '');
    lines.push(`URL: ${context.monitorUrl}`);
    lines.push(`Since: ${formatUtc(context.startedAt)}`);
    if (context.errorKind) {
      const detail = context.errorMessage ? ` (${context.errorMessage})` : '';
      lines.push(`Cause: ${ERROR_KIND_LABELS[context.errorKind]}${detail}`);
    }
  } else {
    subject = `[Vigie] RECOVERED: ${context.monitorName}`;
    const resolvedAt = context.resolvedAt ?? context.startedAt;
    lines.push(`🟢 ${context.monitorName} is back up.`, '');
    lines.push(`URL: ${context.monitorUrl}`);
    lines.push(`Down from ${formatUtc(context.startedAt)} to ${formatUtc(resolvedAt)}`);
    lines.push(`Duration: ${formatDuration(resolvedAt.getTime() - context.startedAt.getTime())}`);
  }

  if (context.statusPageUrl) {
    lines.push('', `Status page: ${context.statusPageUrl}`);
  }
  return { subject, text: lines.join('\n') };
}

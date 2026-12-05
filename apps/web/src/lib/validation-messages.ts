import { MONITOR_LIMITS } from '@vigie/core';
import { z } from 'zod';

type Issue = z.core.$ZodIssue;

/**
 * Parse options that turn Zod's built-in messages into French. Messages written
 * in the schemas themselves (already in French) take precedence.
 */
export const frenchErrors = { error: z.locales.fr().localeError };

const { intervalSeconds, timeoutMs, failureThreshold } = MONITOR_LIMITS;

const MONITOR_NUMBER_MESSAGES: Record<string, string> = {
  intervalSeconds: `Choisissez un intervalle de ${String(intervalSeconds.min)} s à ${String(intervalSeconds.max / 60)} min.`,
  timeoutSeconds: `Saisissez un délai de ${String(timeoutMs.min / 1000)} à ${String(timeoutMs.max / 1000)} secondes.`,
  expectedStatus: 'Saisissez un statut HTTP entre 100 et 599.',
  failureThreshold: `Saisissez un nombre entier de ${String(failureThreshold.min)} à ${String(failureThreshold.max)}.`,
};

/**
 * Message shown under a field of the monitor form. Generic messages such as
 * "Trop petit : nombre doit être >=1" are replaced by sentences that say what
 * to enter.
 */
export function monitorFieldMessage(field: string, issue: Issue): string {
  if (issue.code === 'custom') return issue.message;
  const numberMessage = MONITOR_NUMBER_MESSAGES[field];
  if (numberMessage) return numberMessage;
  const tooLong = issue.code === 'too_big';
  switch (field) {
    case 'name':
      return tooLong
        ? `Le nom ne doit pas dépasser ${String(MONITOR_LIMITS.nameMaxLength)} caractères.`
        : 'Donnez un nom à ce moniteur.';
    case 'url':
      return tooLong ? 'Cette URL est trop longue.' : 'Saisissez une URL en http ou https.';
    case 'method':
      return 'Choisissez GET, HEAD ou POST.';
    case 'keyword':
      return `Le mot-clé ne doit pas dépasser ${String(MONITOR_LIMITS.keywordMaxLength)} caractères.`;
    default:
      return issue.message;
  }
}

/** Message shown for the channel form, which displays a single error. */
export function channelFieldMessage(field: string, issue: Issue): string {
  switch (field) {
    case 'type':
      return 'Choisissez Email ou Telegram.';
    case 'name':
      return issue.code === 'too_big'
        ? 'Le nom ne doit pas dépasser 100 caractères.'
        : 'Donnez un nom à ce canal.';
    default:
      return issue.message;
  }
}

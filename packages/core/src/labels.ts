import type { ErrorKind } from './types';

/** Human-readable cause of a failed check (French UI), shared by alerts and the web app. */
export const ERROR_KIND_LABELS: Record<ErrorKind, string> = {
  TIMEOUT: 'Délai de réponse dépassé',
  DNS: 'Échec de la résolution DNS',
  CONNECTION: 'Connexion impossible',
  TLS: 'Erreur TLS/SSL',
  UNEXPECTED_STATUS: 'Statut HTTP inattendu',
  KEYWORD_MISSING: 'Mot-clé attendu absent',
  UNKNOWN: 'Erreur inconnue',
};

import type { ErrorKind } from './types';

/** Human-readable cause of a failed check, shared by alerts and the web app. */
export const ERROR_KIND_LABELS: Record<ErrorKind, string> = {
  TIMEOUT: 'Timeout',
  DNS: 'DNS resolution failed',
  CONNECTION: 'Connection failed',
  TLS: 'TLS/SSL error',
  UNEXPECTED_STATUS: 'Unexpected HTTP status',
  KEYWORD_MISSING: 'Expected keyword missing',
  UNKNOWN: 'Unknown error',
};

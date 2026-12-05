import type { ErrorKind } from '@vigie/core';

const DNS_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN', 'EAI_NONAME', 'EAI_FAIL', 'ENODATA']);

const CONNECTION_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EPIPE',
  'UND_ERR_SOCKET',
  'UND_ERR_CLOSED',
]);

const TIMEOUT_CODES = new Set([
  'ETIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
]);

const TLS_CODE_PATTERN = /^(ERR_TLS_|ERR_SSL_|CERT_|UNABLE_TO_|DEPTH_ZERO_|SELF_SIGNED_)/;

interface ErrorLike {
  name?: unknown;
  code?: unknown;
  message?: unknown;
  cause?: unknown;
}

function asErrorLike(value: unknown): ErrorLike | null {
  return typeof value === 'object' && value !== null ? value : null;
}

/** Walks the `cause` chain: fetch wraps the real network error in "fetch failed". */
function* causeChain(error: unknown): Generator<ErrorLike> {
  let current = asErrorLike(error);
  for (let depth = 0; current && depth < 5; depth += 1) {
    yield current;
    current = asErrorLike(current.cause);
  }
}

export interface ClassifiedError {
  kind: ErrorKind;
  message: string;
}

/** Maps a network error thrown by fetch to a stable, user-facing error kind. */
export function classifyFetchError(error: unknown): ClassifiedError {
  let deepestMessage: string | null = null;

  for (const entry of causeChain(error)) {
    const code = typeof entry.code === 'string' ? entry.code : null;
    const message = typeof entry.message === 'string' ? entry.message : null;
    if (message) deepestMessage = message;

    if (entry.name === 'TimeoutError' || entry.name === 'AbortError') {
      return { kind: 'TIMEOUT', message: message ?? 'Délai de réponse dépassé' };
    }
    if (code === null) continue;
    if (TIMEOUT_CODES.has(code)) return { kind: 'TIMEOUT', message: message ?? code };
    if (DNS_CODES.has(code)) return { kind: 'DNS', message: message ?? code };
    if (CONNECTION_CODES.has(code)) return { kind: 'CONNECTION', message: message ?? code };
    if (TLS_CODE_PATTERN.test(code)) return { kind: 'TLS', message: message ?? code };
  }

  return { kind: 'UNKNOWN', message: deepestMessage ?? 'Erreur inconnue' };
}

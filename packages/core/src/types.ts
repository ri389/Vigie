export const HTTP_METHODS = ['GET', 'HEAD', 'POST'] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

export const ERROR_KINDS = [
  'TIMEOUT',
  'DNS',
  'CONNECTION',
  'TLS',
  'UNEXPECTED_STATUS',
  'KEYWORD_MISSING',
  'UNKNOWN',
] as const;
/** Why a check failed. Classified by the checker so alerts and the UI can explain it. */
export type ErrorKind = (typeof ERROR_KINDS)[number];

export type CheckStatus = 'UP' | 'DOWN';

/**
 * - PENDING: never checked, or not enough data yet (fewer failures than the threshold
 *   since creation or resume).
 * - UP / DOWN: DOWN means an incident is open.
 * - PAUSED: no checks are scheduled.
 */
export type MonitorStatus = 'PENDING' | 'UP' | 'DOWN' | 'PAUSED';

export type CheckResult =
  | {
      status: 'UP';
      checkedAt: Date;
      statusCode: number;
      responseTimeMs: number;
    }
  | {
      status: 'DOWN';
      checkedAt: Date;
      /** Null when no HTTP response was received (timeout, DNS, connection, TLS). */
      statusCode: number | null;
      /** Null when no HTTP response was received. */
      responseTimeMs: number | null;
      errorKind: ErrorKind;
      errorMessage: string;
    };

import type { CheckResult, ErrorKind, MonitorStatus } from '../types';

/** The part of a monitor's state the incident rules read and write. */
export interface MonitorState {
  status: MonitorStatus;
  consecutiveFailures: number;
  hasOpenIncident: boolean;
}

export interface IncidentPolicy {
  /** Consecutive failed checks required before an incident opens. */
  failureThreshold: number;
}

export type ResolutionReason = 'RECOVERED' | 'MONITOR_PAUSED';

export type IncidentEvent =
  | {
      type: 'INCIDENT_OPENED';
      at: Date;
      errorKind: ErrorKind;
      errorMessage: string;
    }
  | {
      type: 'INCIDENT_RESOLVED';
      at: Date;
      reason: ResolutionReason;
    };

export interface Transition {
  nextState: MonitorState;
  events: IncidentEvent[];
}

export const DEFAULT_FAILURE_THRESHOLD = 3;

export const INITIAL_MONITOR_STATE: MonitorState = Object.freeze({
  status: 'PENDING',
  consecutiveFailures: 0,
  hasOpenIncident: false,
});

function assertValidPolicy(policy: IncidentPolicy): void {
  if (!Number.isInteger(policy.failureThreshold) || policy.failureThreshold < 1) {
    throw new RangeError(
      `failureThreshold must be a positive integer, got ${String(policy.failureThreshold)}`,
    );
  }
}

/**
 * Applies one check result to a monitor's state.
 *
 * Rules:
 * - A failure increments the consecutive failure counter. When it reaches the threshold
 *   and no incident is open, an incident opens and the monitor goes DOWN.
 * - Failures below the threshold do not change the displayed status: a single blip
 *   must not flip a status page to red (they still count against uptime).
 * - A success resets the counter, sets the monitor UP and resolves any open incident.
 * - A result for a PAUSED monitor (a check that was already running when the monitor
 *   was paused) is ignored.
 *
 * Lowering the threshold while failures are accumulating takes effect on the next
 * failure, since the comparison is "greater than or equal".
 */
export function evaluateCheck(
  state: MonitorState,
  result: CheckResult,
  policy: IncidentPolicy,
): Transition {
  assertValidPolicy(policy);

  if (state.status === 'PAUSED') {
    return { nextState: state, events: [] };
  }

  if (result.status === 'UP') {
    const nextState: MonitorState = {
      status: 'UP',
      consecutiveFailures: 0,
      hasOpenIncident: false,
    };
    const events: IncidentEvent[] = state.hasOpenIncident
      ? [{ type: 'INCIDENT_RESOLVED', at: result.checkedAt, reason: 'RECOVERED' }]
      : [];
    return { nextState, events };
  }

  const consecutiveFailures = state.consecutiveFailures + 1;

  if (state.hasOpenIncident) {
    return {
      nextState: { status: 'DOWN', consecutiveFailures, hasOpenIncident: true },
      events: [],
    };
  }

  if (consecutiveFailures >= policy.failureThreshold) {
    return {
      nextState: { status: 'DOWN', consecutiveFailures, hasOpenIncident: true },
      events: [
        {
          type: 'INCIDENT_OPENED',
          at: result.checkedAt,
          errorKind: result.errorKind,
          errorMessage: result.errorMessage,
        },
      ],
    };
  }

  return {
    nextState: { status: state.status, consecutiveFailures, hasOpenIncident: false },
    events: [],
  };
}

/**
 * Pausing stops monitoring, so an open incident can no longer be resolved by a check.
 * It is closed with reason MONITOR_PAUSED; the notification layer does not announce
 * it as a recovery.
 */
export function pauseMonitor(state: MonitorState, at: Date): Transition {
  if (state.status === 'PAUSED') {
    return { nextState: state, events: [] };
  }
  return {
    nextState: { status: 'PAUSED', consecutiveFailures: 0, hasOpenIncident: false },
    events: state.hasOpenIncident
      ? [{ type: 'INCIDENT_RESOLVED', at, reason: 'MONITOR_PAUSED' }]
      : [],
  };
}

/** Resuming starts from a clean slate: the next checks decide the status. */
export function resumeMonitor(state: MonitorState): Transition {
  if (state.status !== 'PAUSED') {
    return { nextState: state, events: [] };
  }
  return { nextState: { ...INITIAL_MONITOR_STATE }, events: [] };
}

/** Whether an event should trigger an outgoing alert. */
export function shouldNotify(event: IncidentEvent): boolean {
  return event.type === 'INCIDENT_OPENED' || event.reason === 'RECOVERED';
}

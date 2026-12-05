import { describe, expect, it } from 'vitest';
import type { CheckResult } from '../types';
import {
  DEFAULT_FAILURE_THRESHOLD,
  INITIAL_MONITOR_STATE,
  evaluateCheck,
  pauseMonitor,
  resumeMonitor,
  shouldNotify,
  type IncidentEvent,
  type MonitorState,
} from './evaluate';

let clock = Date.UTC(2026, 0, 1);
function nextTime(): Date {
  clock += 30_000;
  return new Date(clock);
}

function up(): CheckResult {
  return { status: 'UP', checkedAt: nextTime(), statusCode: 200, responseTimeMs: 120 };
}

function down(errorMessage = 'Request timed out after 10000 ms'): CheckResult {
  return {
    status: 'DOWN',
    checkedAt: nextTime(),
    statusCode: null,
    responseTimeMs: null,
    errorKind: 'TIMEOUT',
    errorMessage,
  };
}

/** Feeds results in order and collects every emitted event. */
function run(
  results: CheckResult[],
  from: MonitorState = INITIAL_MONITOR_STATE,
  failureThreshold = DEFAULT_FAILURE_THRESHOLD,
): { state: MonitorState; events: IncidentEvent[] } {
  let state = from;
  const events: IncidentEvent[] = [];
  for (const result of results) {
    const transition = evaluateCheck(state, result, { failureThreshold });
    state = transition.nextState;
    events.push(...transition.events);
  }
  return { state, events };
}

const downWithIncident: MonitorState = {
  status: 'DOWN',
  consecutiveFailures: 3,
  hasOpenIncident: true,
};

describe('evaluateCheck: consecutive failure rule', () => {
  it('does not open an incident below the threshold', () => {
    const { state, events } = run([down(), down()]);
    expect(events).toEqual([]);
    expect(state).toEqual({ status: 'PENDING', consecutiveFailures: 2, hasOpenIncident: false });
  });

  it('opens exactly one incident when the threshold is reached', () => {
    const third = down('connect ECONNREFUSED');
    const { state, events } = run([down(), down(), third]);
    expect(state).toEqual({ status: 'DOWN', consecutiveFailures: 3, hasOpenIncident: true });
    expect(events).toEqual([
      {
        type: 'INCIDENT_OPENED',
        at: third.checkedAt,
        errorKind: 'TIMEOUT',
        errorMessage: 'connect ECONNREFUSED',
      },
    ]);
  });

  it('does not open a second incident while one is open', () => {
    const { state, events } = run([down(), down(), down(), down(), down()]);
    expect(events.filter((e) => e.type === 'INCIDENT_OPENED')).toHaveLength(1);
    expect(state.consecutiveFailures).toBe(5);
  });

  it('resets the counter when a success interrupts the failures', () => {
    const { state, events } = run([down(), down(), up(), down(), down()]);
    expect(events).toEqual([]);
    expect(state).toEqual({ status: 'UP', consecutiveFailures: 2, hasOpenIncident: false });
  });

  it('keeps an UP monitor UP during failures below the threshold', () => {
    const { state } = run([up(), down(), down()]);
    expect(state.status).toBe('UP');
  });

  it('opens an incident on the first failure when the threshold is 1', () => {
    const { state, events } = run([down()], INITIAL_MONITOR_STATE, 1);
    expect(state.status).toBe('DOWN');
    expect(events.map((e) => e.type)).toEqual(['INCIDENT_OPENED']);
  });

  it('applies a lowered threshold on the next failure', () => {
    const afterFour = run([down(), down(), down(), down()], INITIAL_MONITOR_STATE, 5).state;
    expect(afterFour.hasOpenIncident).toBe(false);
    const { events } = run([down()], afterFour, 2);
    expect(events.map((e) => e.type)).toEqual(['INCIDENT_OPENED']);
  });

  it('rejects an invalid threshold', () => {
    for (const failureThreshold of [0, -1, 1.5, Number.NaN]) {
      expect(() => evaluateCheck(INITIAL_MONITOR_STATE, down(), { failureThreshold })).toThrow(
        RangeError,
      );
    }
  });
});

describe('evaluateCheck: incident resolution', () => {
  it('resolves the open incident on the first success', () => {
    const recovery = up();
    const { state, events } = run([recovery], downWithIncident);
    expect(state).toEqual({ status: 'UP', consecutiveFailures: 0, hasOpenIncident: false });
    expect(events).toEqual([
      { type: 'INCIDENT_RESOLVED', at: recovery.checkedAt, reason: 'RECOVERED' },
    ]);
  });

  it('emits nothing on success when no incident is open', () => {
    expect(run([up(), up()]).events).toEqual([]);
  });

  it('handles a full outage cycle: open, stay down, resolve, reopen', () => {
    const { events } = run([down(), down(), down(), down(), up(), down(), down(), down()]);
    expect(events.map((e) => e.type)).toEqual([
      'INCIDENT_OPENED',
      'INCIDENT_RESOLVED',
      'INCIDENT_OPENED',
    ]);
  });
});

describe('evaluateCheck: paused monitors', () => {
  it('ignores results that arrive after the monitor was paused', () => {
    const paused: MonitorState = {
      status: 'PAUSED',
      consecutiveFailures: 0,
      hasOpenIncident: false,
    };
    const { state, events } = run([down(), down(), down(), up()], paused);
    expect(state).toBe(paused);
    expect(events).toEqual([]);
  });
});

describe('pauseMonitor / resumeMonitor', () => {
  const at = new Date(Date.UTC(2026, 0, 2));

  it('closes an open incident without treating it as a recovery', () => {
    const { nextState, events } = pauseMonitor(downWithIncident, at);
    expect(nextState).toEqual({ status: 'PAUSED', consecutiveFailures: 0, hasOpenIncident: false });
    expect(events).toEqual([{ type: 'INCIDENT_RESOLVED', at, reason: 'MONITOR_PAUSED' }]);
    expect(events.some(shouldNotify)).toBe(false);
  });

  it('pauses a healthy monitor without events', () => {
    const healthy: MonitorState = { status: 'UP', consecutiveFailures: 1, hasOpenIncident: false };
    expect(pauseMonitor(healthy, at)).toEqual({
      nextState: { status: 'PAUSED', consecutiveFailures: 0, hasOpenIncident: false },
      events: [],
    });
  });

  it('is idempotent', () => {
    const paused = pauseMonitor(downWithIncident, at).nextState;
    expect(pauseMonitor(paused, at)).toEqual({ nextState: paused, events: [] });
  });

  it('resumes to PENDING with a clean counter', () => {
    const paused = pauseMonitor(downWithIncident, at).nextState;
    expect(resumeMonitor(paused).nextState).toEqual(INITIAL_MONITOR_STATE);
  });

  it('does nothing when resuming a monitor that is not paused', () => {
    expect(resumeMonitor(downWithIncident).nextState).toBe(downWithIncident);
  });
});

describe('shouldNotify', () => {
  const at = new Date();

  it('notifies on opening and on recovery only', () => {
    expect(
      shouldNotify({ type: 'INCIDENT_OPENED', at, errorKind: 'DNS', errorMessage: 'ENOTFOUND' }),
    ).toBe(true);
    expect(shouldNotify({ type: 'INCIDENT_RESOLVED', at, reason: 'RECOVERED' })).toBe(true);
    expect(shouldNotify({ type: 'INCIDENT_RESOLVED', at, reason: 'MONITOR_PAUSED' })).toBe(false);
  });
});

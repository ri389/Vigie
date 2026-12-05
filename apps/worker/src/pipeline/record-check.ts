import {
  evaluateCheck,
  type CheckResult,
  type IncidentEvent,
  type MonitorState,
  type MonitorStatus,
} from '@vigie/core';
import type { Db } from '@vigie/db';
import { enqueueIncidentNotifications } from '../notifications/outbox';

export type IncidentChange =
  | {
      type: 'OPENED';
      incidentId: string;
      event: Extract<IncidentEvent, { type: 'INCIDENT_OPENED' }>;
    }
  | {
      type: 'RESOLVED';
      incidentId: string;
      event: Extract<IncidentEvent, { type: 'INCIDENT_RESOLVED' }>;
    };

export type RecordOutcome =
  | { recorded: false; reason: 'MONITOR_NOT_FOUND' | 'MONITOR_PAUSED' }
  | {
      recorded: true;
      previousState: MonitorState;
      nextState: MonitorState;
      changes: IncidentChange[];
      /** Outbox entries created in the same transaction, to be delivered. */
      notificationIds: string[];
    };

interface LockedMonitorRow {
  status: MonitorStatus;
  consecutiveFailures: number;
  failureThreshold: number;
}

/**
 * Persists a check result and applies the incident rules, atomically.
 *
 * The monitor row is locked (SELECT ... FOR UPDATE) for the duration of the
 * transaction, so results of the same monitor are evaluated one at a time even
 * if several workers run in parallel. The partial unique index on Incident is a
 * second safety net against two open incidents.
 */
export async function recordCheck(
  db: Db,
  monitorId: string,
  result: CheckResult,
): Promise<RecordOutcome> {
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<LockedMonitorRow[]>`
      SELECT "status", "consecutiveFailures", "failureThreshold"
      FROM "Monitor"
      WHERE "id" = ${monitorId}
      FOR UPDATE`;
    const monitor = rows[0];
    if (!monitor) {
      return { recorded: false, reason: 'MONITOR_NOT_FOUND' } as const;
    }
    if (monitor.status === 'PAUSED') {
      // The check started before the monitor was paused: discard it.
      return { recorded: false, reason: 'MONITOR_PAUSED' } as const;
    }

    const openIncident = await tx.incident.findFirst({
      where: { monitorId, resolvedAt: null },
      select: { id: true },
    });

    const previousState: MonitorState = {
      status: monitor.status,
      consecutiveFailures: monitor.consecutiveFailures,
      hasOpenIncident: openIncident !== null,
    };
    const { nextState, events } = evaluateCheck(previousState, result, {
      failureThreshold: monitor.failureThreshold,
    });

    await tx.checkResult.create({
      data: {
        monitorId,
        checkedAt: result.checkedAt,
        status: result.status,
        statusCode: result.statusCode,
        responseTimeMs: result.responseTimeMs,
        errorKind: result.status === 'DOWN' ? result.errorKind : null,
        errorMessage: result.status === 'DOWN' ? result.errorMessage : null,
      },
    });

    await tx.monitor.update({
      where: { id: monitorId },
      data: {
        status: nextState.status,
        consecutiveFailures: nextState.consecutiveFailures,
        lastCheckedAt: result.checkedAt,
      },
    });

    const changes: IncidentChange[] = [];
    for (const event of events) {
      if (event.type === 'INCIDENT_OPENED') {
        const incident = await tx.incident.create({
          data: {
            monitorId,
            startedAt: event.at,
            errorKind: event.errorKind,
            errorMessage: event.errorMessage,
          },
          select: { id: true },
        });
        changes.push({ type: 'OPENED', incidentId: incident.id, event });
      } else if (openIncident) {
        await tx.incident.update({
          where: { id: openIncident.id },
          data: { resolvedAt: event.at, resolutionReason: event.reason },
        });
        changes.push({ type: 'RESOLVED', incidentId: openIncident.id, event });
      }
    }

    const notificationIds = await enqueueIncidentNotifications(tx, changes);

    return { recorded: true, previousState, nextState, changes, notificationIds } as const;
  });
}

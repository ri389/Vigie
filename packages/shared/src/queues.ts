import { z } from 'zod';

/**
 * Queue names and job payloads shared by the web app (producer of control
 * messages) and the worker. Payloads are validated on consumption: a job is
 * data coming from outside the process.
 */
export const QUEUE_NAMES = {
  /** One repeatable job per active monitor. */
  checks: 'checks',
  /** Monitor configuration changed: the worker re-syncs its schedule. */
  control: 'control',
  /** Outgoing alerts, with retries. */
  notifications: 'notifications',
  /** Periodic housekeeping: schedule reconciliation, aggregation, retention. */
  maintenance: 'maintenance',
} as const;

export const checkJobSchema = z.object({ monitorId: z.string().min(1) });
export type CheckJob = z.infer<typeof checkJobSchema>;

export const monitorChangedJobSchema = z.object({ monitorId: z.string().min(1) });
export type MonitorChangedJob = z.infer<typeof monitorChangedJobSchema>;

export const notificationJobSchema = z.object({ notificationId: z.string().min(1) });
export type NotificationJob = z.infer<typeof notificationJobSchema>;

/** Job scheduler id of a monitor in the checks queue. */
export function monitorSchedulerId(monitorId: string): string {
  return `monitor:${monitorId}`;
}

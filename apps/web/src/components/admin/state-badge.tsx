import type { MonitorStatus } from '@vigie/core';
import { serviceStateLabel, toServiceState } from '@/lib/status-view';
import { SERVICE_SIGNAL } from '../status/signal';

export function StateBadge({ status }: { status: MonitorStatus }) {
  const state = toServiceState(status);
  return (
    <span className="inline-flex items-center gap-2 text-sm whitespace-nowrap">
      <span aria-hidden="true" className={`size-2 rounded-full ${SERVICE_SIGNAL[state]}`} />
      {state === 'pending'
        ? 'En attente'
        : state === 'paused'
          ? 'En pause'
          : serviceStateLabel(state)}
    </span>
  );
}

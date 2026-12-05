import type { Job, Queue, RepeatOptions } from 'bullmq';
import type { Logger } from '../logger';

/** A periodic housekeeping task run by the maintenance queue. */
export interface MaintenanceTask {
  name: string;
  schedule: Omit<RepeatOptions, 'key'>;
  run: () => Promise<unknown>;
}

/** Registers (or updates) a job scheduler for every task. */
export async function scheduleMaintenanceTasks(
  queue: Queue,
  tasks: readonly MaintenanceTask[],
): Promise<void> {
  for (const task of tasks) {
    await queue.upsertJobScheduler(task.name, task.schedule, {
      name: task.name,
      opts: { removeOnComplete: true, removeOnFail: 100 },
    });
  }
}

export function createMaintenanceProcessor(tasks: readonly MaintenanceTask[], logger: Logger) {
  const byName = new Map(tasks.map((task) => [task.name, task]));
  return async (job: Pick<Job, 'name'>): Promise<unknown> => {
    const task = byName.get(job.name);
    if (!task) throw new Error(`Unknown maintenance task: ${job.name}`);
    const result = await task.run();
    logger.info({ task: task.name, result }, 'Maintenance task completed');
    return result;
  };
}

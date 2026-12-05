import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { createMaintenanceProcessor, type MaintenanceTask } from './maintenance';

const logger = pino({ level: 'silent' });

describe('createMaintenanceProcessor', () => {
  const tasks: MaintenanceTask[] = [
    { name: 'purge', schedule: { every: 1000 }, run: () => Promise.resolve({ deleted: 3 }) },
  ];

  it('runs the task matching the job name', async () => {
    await expect(createMaintenanceProcessor(tasks, logger)({ name: 'purge' })).resolves.toEqual({
      deleted: 3,
    });
  });

  it('rejects unknown tasks', async () => {
    await expect(createMaintenanceProcessor(tasks, logger)({ name: 'nope' })).rejects.toThrow(
      'Unknown maintenance task: nope',
    );
  });
});

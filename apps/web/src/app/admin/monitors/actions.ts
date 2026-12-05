'use server';

import { monitorConfigSchema } from '@vigie/core';
import {
  createMonitor,
  deleteMonitor,
  pauseMonitor,
  resumeMonitor,
  updateMonitor,
} from '@vigie/db';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { formText, formTexts } from '@/lib/form-data';
import { frenchErrors, monitorFieldMessage } from '@/lib/validation-messages';
import { getDb } from '@/server/db';
import { notifyMonitorChanged } from '@/server/redis';
import { requireAdmin } from '@/server/session';

export interface MonitorFormValues {
  name: string;
  url: string;
  method: string;
  intervalSeconds: string;
  timeoutSeconds: string;
  expectedStatus: string;
  keyword: string;
  failureThreshold: string;
  statusPageIds: string[];
}

export interface MonitorFormState {
  values: MonitorFormValues;
  errors: Partial<Record<keyof MonitorFormValues | 'form', string>>;
}

function readValues(formData: FormData): MonitorFormValues {
  const text = (key: string) => formText(formData, key);
  return {
    name: text('name'),
    url: text('url').trim(),
    method: text('method'),
    intervalSeconds: text('intervalSeconds'),
    timeoutSeconds: text('timeoutSeconds'),
    expectedStatus: text('expectedStatus'),
    keyword: text('keyword'),
    failureThreshold: text('failureThreshold'),
    statusPageIds: formTexts(formData, 'statusPageIds'),
  };
}

/** Numbers come from text inputs: an empty or non-numeric field must fail validation. */
function toNumber(value: string): number {
  return value.trim() === '' ? Number.NaN : Number(value);
}

function validate(values: MonitorFormValues) {
  const result = monitorConfigSchema.safeParse(
    {
      name: values.name,
      url: values.url,
      method: values.method,
      intervalSeconds: toNumber(values.intervalSeconds),
      timeoutMs: Math.round(toNumber(values.timeoutSeconds) * 1000),
      expectedStatus: toNumber(values.expectedStatus),
      keyword: values.keyword,
      failureThreshold: toNumber(values.failureThreshold),
    },
    frenchErrors,
  );
  if (result.success) return { config: result.data, errors: {} };

  const errors: MonitorFormState['errors'] = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0] === 'timeoutMs' ? 'timeoutSeconds' : issue.path[0];
    const key = (typeof field === 'string' ? field : 'form') as keyof MonitorFormState['errors'];
    errors[key] ??= monitorFieldMessage(key, issue);
  }
  return { config: null, errors };
}

async function afterChange(monitorId: string): Promise<void> {
  await notifyMonitorChanged(monitorId);
  revalidatePath('/admin', 'layout');
  revalidatePath('/status/[slug]', 'page');
}

export async function saveMonitor(
  monitorId: string | null,
  _previous: MonitorFormState,
  formData: FormData,
): Promise<MonitorFormState> {
  await requireAdmin();
  const values = readValues(formData);
  const { config, errors } = validate(values);
  if (!config) return { values, errors };

  const db = getDb();
  let id = monitorId;
  if (id === null) {
    id = (await createMonitor(db, config, values.statusPageIds)).id;
  } else if (!(await updateMonitor(db, id, config, values.statusPageIds))) {
    return { values, errors: { form: 'Ce moniteur n’existe plus.' } };
  }
  await afterChange(id);
  redirect(`/admin/monitors/${id}`);
}

export async function setMonitorPaused(monitorId: string, paused: boolean): Promise<void> {
  await requireAdmin();
  const db = getDb();
  if (paused) await pauseMonitor(db, monitorId);
  else await resumeMonitor(db, monitorId);
  await afterChange(monitorId);
}

export async function removeMonitor(monitorId: string): Promise<void> {
  await requireAdmin();
  await deleteMonitor(getDb(), monitorId);
  await afterChange(monitorId);
  redirect('/admin');
}

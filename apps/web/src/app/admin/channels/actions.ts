'use server';

import { notificationChannelSchema } from '@vigie/core';
import { Prisma } from '@vigie/db';
import { revalidatePath } from 'next/cache';
import { getDb } from '@/server/db';
import { formText } from '@/lib/form-data';
import { channelFieldMessage, frenchErrors } from '@/lib/validation-messages';
import { requireAdmin } from '@/server/session';

export interface ChannelFormState {
  values: { type: string; name: string; target: string };
  error: string | null;
  saved: boolean;
}

export async function addChannel(
  _previous: ChannelFormState,
  formData: FormData,
): Promise<ChannelFormState> {
  await requireAdmin();
  const values = {
    type: formText(formData, 'type'),
    name: formText(formData, 'name'),
    target: formText(formData, 'target').trim(),
  };
  const parsed = notificationChannelSchema.safeParse(values, frenchErrors);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const error = issue ? channelFieldMessage(String(issue.path[0]), issue) : 'Canal invalide.';
    return { values, error, saved: false };
  }
  try {
    await getDb().notificationChannel.create({ data: parsed.data });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return { values, error: 'Cette destination existe déjà.', saved: false };
    }
    throw error;
  }
  revalidatePath('/admin/channels');
  return { values: { type: values.type, name: '', target: '' }, error: null, saved: true };
}

export async function setChannelEnabled(channelId: string, enabled: boolean): Promise<void> {
  await requireAdmin();
  await getDb().notificationChannel.updateMany({ where: { id: channelId }, data: { enabled } });
  revalidatePath('/admin/channels');
}

export async function removeChannel(channelId: string): Promise<void> {
  await requireAdmin();
  await getDb().notificationChannel.deleteMany({ where: { id: channelId } });
  revalidatePath('/admin/channels');
}

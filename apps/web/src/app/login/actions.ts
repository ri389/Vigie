'use server';

import { hashPassword, verifyPassword } from '@vigie/db';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { formText } from '@/lib/form-data';
import { safeAdminRedirect } from '@/lib/safe-redirect';
import { getDb } from '@/server/db';
import { hitRateLimit, resetRateLimit } from '@/server/rate-limit';
import { createSession, deleteSession } from '@/server/session';

export interface LoginState {
  error: string | null;
  email: string;
}

const MAX_ATTEMPTS = 5;
const WINDOW_SECONDS = 15 * 60;

// Verified when the email is unknown, so both cases take the same time and the
// response does not reveal which emails have an account.
let dummyHash: Promise<string> | undefined;

async function clientIp(): Promise<string> {
  const forwarded = (await headers()).get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() ?? 'unknown';
}

export async function login(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const email = formText(formData, 'email').trim().toLowerCase();
  const password = formText(formData, 'password');
  if (!email || !password) {
    return { error: 'Saisissez votre adresse email et votre mot de passe.', email };
  }

  const limitKey = `login:${await clientIp()}`;
  const limit = await hitRateLimit(limitKey, MAX_ATTEMPTS, WINDOW_SECONDS);
  if (!limit.allowed) {
    const minutes = Math.ceil(limit.retryAfterSeconds / 60);
    return {
      error: `Trop de tentatives. Réessayez dans ${String(minutes)} minute${minutes > 1 ? 's' : ''}.`,
      email,
    };
  }

  const admin = await getDb().adminUser.findUnique({ where: { email } });
  dummyHash ??= hashPassword('vigie-dummy-password');
  const valid = await verifyPassword(admin?.passwordHash ?? (await dummyHash), password);
  if (!admin || !valid) {
    return { error: 'Adresse email ou mot de passe incorrect.', email };
  }

  await resetRateLimit(limitKey);
  await createSession({ adminId: admin.id, email: admin.email });
  redirect(safeAdminRedirect(formData.get('next')));
}

export async function logout(): Promise<void> {
  await deleteSession();
  redirect('/login');
}

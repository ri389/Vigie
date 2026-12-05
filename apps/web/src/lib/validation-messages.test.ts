import { monitorConfigSchema, notificationChannelSchema } from '@vigie/core';
import { describe, expect, it } from 'vitest';
import { channelFieldMessage, frenchErrors, monitorFieldMessage } from './validation-messages';

const validMonitor = {
  name: 'API',
  url: 'https://example.com',
  method: 'GET',
  intervalSeconds: 60,
  timeoutMs: 5_000,
  expectedStatus: 200,
  keyword: '',
  failureThreshold: 3,
};

/** First issue for each field, as the monitor form shows them. */
function monitorErrors(input: Record<string, unknown>): Record<string, string> {
  const result = monitorConfigSchema.safeParse({ ...validMonitor, ...input }, frenchErrors);
  const errors: Record<string, string> = {};
  for (const issue of result.error?.issues ?? []) {
    const field = issue.path[0] === 'timeoutMs' ? 'timeoutSeconds' : String(issue.path[0]);
    errors[field] ??= monitorFieldMessage(field, issue);
  }
  return errors;
}

describe('monitorFieldMessage', () => {
  it('says what to enter in number fields', () => {
    expect(monitorErrors({ failureThreshold: Number.NaN, expectedStatus: 42 })).toEqual({
      failureThreshold: 'Saisissez un nombre entier de 1 à 10.',
      expectedStatus: 'Saisissez un statut HTTP entre 100 et 599.',
    });
    expect(monitorErrors({ timeoutMs: 120_000 }).timeoutSeconds).toBe(
      'Saisissez un délai de 1 à 60 secondes.',
    );
  });

  it('keeps the messages written in the schema', () => {
    expect(monitorErrors({ intervalSeconds: 30, timeoutMs: 30_000 })).toEqual({
      timeoutSeconds: 'Le délai doit être inférieur à l’intervalle entre deux vérifications.',
    });
    expect(monitorErrors({ url: 'ftp://example.com' }).url).toBe(
      'Saisissez une URL en http ou https.',
    );
  });

  it('explains empty or invalid text fields', () => {
    expect(monitorErrors({ name: '  ', method: 'PUT' })).toEqual({
      name: 'Donnez un nom à ce moniteur.',
      method: 'Choisissez GET, HEAD ou POST.',
    });
  });
});

describe('channelFieldMessage', () => {
  function channelError(input: Record<string, unknown>): string | undefined {
    const result = notificationChannelSchema.safeParse(input, frenchErrors);
    const issue = result.error?.issues[0];
    return issue && channelFieldMessage(String(issue.path[0]), issue);
  }

  it('returns French messages', () => {
    expect(channelError({ type: 'SMS', name: 'x', target: 'y' })).toBe(
      'Choisissez Email ou Telegram.',
    );
    expect(channelError({ type: 'EMAIL', name: '', target: 'a@b.co' })).toBe(
      'Donnez un nom à ce canal.',
    );
    expect(channelError({ type: 'EMAIL', name: 'Ops', target: 'nope' })).toBe(
      'Saisissez une adresse email valide.',
    );
  });
});

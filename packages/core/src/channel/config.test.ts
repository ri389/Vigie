import { describe, expect, it } from 'vitest';
import { notificationChannelSchema } from './config';

describe('notificationChannelSchema', () => {
  it('accepts an email channel', () => {
    expect(
      notificationChannelSchema.parse({ type: 'EMAIL', name: ' Me ', target: 'me@example.com' }),
    ).toEqual({ type: 'EMAIL', name: 'Me', target: 'me@example.com' });
  });

  it('accepts user and group Telegram chat ids', () => {
    for (const target of ['123456789', '-1001234567890']) {
      expect(
        notificationChannelSchema.safeParse({ type: 'TELEGRAM', name: 'Phone', target }).success,
      ).toBe(true);
    }
  });

  it('validates the target according to the type', () => {
    expect(
      notificationChannelSchema.safeParse({ type: 'EMAIL', name: 'Me', target: '123' }).success,
    ).toBe(false);
    expect(
      notificationChannelSchema.safeParse({ type: 'TELEGRAM', name: 'Me', target: 'me@x.io' })
        .success,
    ).toBe(false);
  });

  it('rejects unknown types', () => {
    expect(
      notificationChannelSchema.safeParse({ type: 'SMS', name: 'x', target: '1' }).success,
    ).toBe(false);
  });
});

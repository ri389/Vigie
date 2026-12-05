import { z } from 'zod';

/** An alert destination: an email address or a Telegram chat id. */
export const notificationChannelSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('EMAIL'),
    name: z.string().trim().min(1).max(100),
    target: z.email({ error: 'Enter a valid email address' }),
  }),
  z.object({
    type: z.literal('TELEGRAM'),
    name: z.string().trim().min(1).max(100),
    target: z
      .string()
      .trim()
      .regex(/^-?\d{1,20}$/, { error: 'A Telegram chat id is a number, possibly negative' }),
  }),
]);

export type NotificationChannelInput = z.input<typeof notificationChannelSchema>;
export type NotificationChannelConfig = z.output<typeof notificationChannelSchema>;

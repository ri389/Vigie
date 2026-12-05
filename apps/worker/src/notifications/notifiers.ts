import { createTransport, type Transporter } from 'nodemailer';
import type { AlertMessage } from './messages';

export type ChannelKind = 'EMAIL' | 'TELEGRAM';

/** Sends one alert to one target (an email address, a Telegram chat id). */
export interface Notifier {
  send(target: string, message: AlertMessage): Promise<void>;
}

/** Raised when a channel type is used without its provider being configured. */
export class NotifierNotConfiguredError extends Error {
  constructor(kind: ChannelKind) {
    super(`${kind} alerts are not configured on this server`);
    this.name = 'NotifierNotConfiguredError';
  }
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string | undefined;
  password: string | undefined;
  from: string;
}

export function createEmailNotifier(config: SmtpConfig): Notifier {
  const transporter: Transporter = createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    ...(config.user ? { auth: { user: config.user, pass: config.password ?? '' } } : {}),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return {
    async send(target, message) {
      await transporter.sendMail({
        from: config.from,
        to: target,
        subject: message.subject,
        text: message.text,
      });
    },
  };
}

export interface TelegramConfig {
  botToken: string;
  /** Overridable for tests. */
  apiBaseUrl?: string;
}

export function createTelegramNotifier({
  botToken,
  apiBaseUrl = 'https://api.telegram.org',
}: TelegramConfig): Notifier {
  return {
    async send(chatId, message) {
      const response = await fetch(`${apiBaseUrl}/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: message.text,
          link_preview_options: { is_disabled: true },
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        // Telegram explains failures in `description`; never echo the token-bearing URL.
        const body = (await response.json().catch(() => null)) as { description?: string } | null;
        throw new Error(
          `Telegram API error ${String(response.status)}: ${body?.description ?? response.statusText}`,
        );
      }
    },
  };
}

export type NotifierRegistry = Partial<Record<ChannelKind, Notifier>>;

export function getNotifier(registry: NotifierRegistry, kind: ChannelKind): Notifier {
  const notifier = registry[kind];
  if (!notifier) throw new NotifierNotConfiguredError(kind);
  return notifier;
}

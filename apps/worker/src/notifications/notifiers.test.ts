import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { GenericContainer, Wait, type StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  NotifierNotConfiguredError,
  createEmailNotifier,
  createTelegramNotifier,
  getNotifier,
} from './notifiers';

const message = { subject: '[Vigie] EN PANNE : API', text: '🔴 API est en panne.' };

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

describe('Telegram notifier', () => {
  let server: Server;
  let apiBaseUrl: string;
  const received: { path: string; body: unknown }[] = [];

  beforeAll(async () => {
    server = createServer((req, res) => {
      void readJson(req).then((body) => {
        received.push({ path: req.url ?? '', body });
        const chatId = (body as { chat_id: string }).chat_id;
        if (chatId === 'unknown') {
          res
            .writeHead(400, { 'content-type': 'application/json' })
            .end(JSON.stringify({ ok: false, description: 'Bad Request: chat not found' }));
          return;
        }
        res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    apiBaseUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('posts the message to the bot API', async () => {
    const notifier = createTelegramNotifier({ botToken: '123:abc', apiBaseUrl });
    await notifier.send('42', message);
    expect(received.at(-1)).toEqual({
      path: '/bot123:abc/sendMessage',
      body: { chat_id: '42', text: message.text, link_preview_options: { is_disabled: true } },
    });
  });

  it('surfaces the API error description without leaking the token', async () => {
    const notifier = createTelegramNotifier({ botToken: '123:secret', apiBaseUrl });
    const error: unknown = await notifier.send('unknown', message).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('Telegram API error 400: Bad Request: chat not found');
    expect((error as Error).message).not.toContain('secret');
  });
});

describe('Email notifier (Mailpit)', () => {
  let mailpit: StartedTestContainer;

  beforeAll(async () => {
    mailpit = await new GenericContainer('axllent/mailpit:latest')
      .withExposedPorts(1025, 8025)
      .withWaitStrategy(Wait.forHttp('/livez', 8025))
      .start();
  }, 120_000);

  afterAll(async () => {
    await mailpit.stop();
  });

  it('delivers the alert over SMTP', async () => {
    const notifier = createEmailNotifier({
      host: mailpit.getHost(),
      port: mailpit.getMappedPort(1025),
      secure: false,
      user: undefined,
      password: undefined,
      from: 'Vigie <alerts@vigie.test>',
    });

    await notifier.send('me@example.com', message);

    const api = `http://${mailpit.getHost()}:${String(mailpit.getMappedPort(8025))}/api/v1`;
    const list = (await (await fetch(`${api}/messages`)).json()) as {
      messages: { ID: string; Subject: string; To: { Address: string }[] }[];
    };
    expect(list.messages).toHaveLength(1);
    const [sent] = list.messages;
    expect(sent?.Subject).toBe(message.subject);
    expect(sent?.To[0]?.Address).toBe('me@example.com');
    const full = (await (await fetch(`${api}/message/${sent?.ID ?? ''}`)).json()) as {
      Text: string;
    };
    expect(full.Text.trim()).toBe(message.text);
  });
});

describe('getNotifier', () => {
  it('fails clearly when a channel type is not configured', () => {
    expect(() => getNotifier({}, 'TELEGRAM')).toThrow(NotifierNotConfiguredError);
    expect(() => getNotifier({}, 'TELEGRAM')).toThrow('TELEGRAM alerts are not configured');
  });
});

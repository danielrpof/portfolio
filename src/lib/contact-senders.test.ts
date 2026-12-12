// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { ContactMessage } from './contact-send';
import {
  pickSender,
  resendSender,
  TEST_FAILURE_EMAIL,
  testSender,
} from './contact-senders';

const KEY = 'test-key-4d1f9';
const TO = 'owner@owner-mail.test';
const ENV = { RESEND_API_KEY: KEY, CONTACT_TO_EMAIL: TO };
const MESSAGE: ContactMessage = {
  name: 'Ana',
  email: 'ana@example.test',
  message: 'Hello there',
  locale: 'en',
};

type Call = { url: string; init: RequestInit };

function fakeFetch(
  reply: () => Response | Promise<Response> = () =>
    new Response('{"id":"abc"}', { status: 200 }),
) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return reply();
  }) as typeof fetch;
  return { fetchImpl, calls };
}

const logger = () => ({ error: vi.fn() });

const bodyOf = (call: Call) => JSON.parse(String(call.init.body));

const LINE_SEPARATOR = String.fromCharCode(0x2028);

describe('testSender', () => {
  it('reports success for a normal address without any request', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    try {
      await expect(testSender.send(MESSAGE)).resolves.toBe(true);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it.each([
    TEST_FAILURE_EMAIL,
    TEST_FAILURE_EMAIL.toUpperCase(),
    `  ${TEST_FAILURE_EMAIL} `,
  ])('reports a failure only for its trigger address %j', async (email) => {
    const spy = vi.spyOn(globalThis, 'fetch');
    try {
      await expect(testSender.send({ ...MESSAGE, email })).resolves.toBe(false);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('resendSender', () => {
  it('makes one authenticated JSON request to the Resend endpoint', async () => {
    const { fetchImpl, calls } = fakeFetch();
    const sender = resendSender(ENV, { fetchImpl, log: logger() });
    await expect(
      sender.send({ ...MESSAGE, locale: 'es', message: 'Hola\nmundo' }),
    ).resolves.toBe(true);

    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call.url).toBe('https://api.resend.com/emails');
    expect(call.init.method).toBe('POST');
    const headers = new Headers(call.init.headers);
    expect(headers.get('authorization')).toBe(`Bearer ${KEY}`);
    expect(headers.get('content-type')).toBe('application/json');
    expect(call.init.signal).toBeInstanceOf(AbortSignal);

    const body = bodyOf(call);
    expect(Object.keys(body).sort()).toEqual(
      ['from', 'reply_to', 'subject', 'text', 'to'].sort(),
    );
    expect(body.from).toBe('Portfolio <onboarding@resend.dev>');
    expect(body.to).toBe(TO);
    expect(body.reply_to).toBe('ana@example.test');
    expect(body.subject).toBe('Portfolio: message from Ana (ES)');
    expect(body.text).toContain('Name: Ana');
    expect(body.text).toContain('Email: ana@example.test');
    expect(body.text).toContain('Language: ES');
    expect(body.text).toContain('Hola\nmundo');
    expect(body.text).toBe(
      'Name: Ana\nEmail: ana@example.test\nLanguage: ES\n\nHola\nmundo',
    );
  });

  it('never takes the recipient or sender from the message', async () => {
    const { fetchImpl, calls } = fakeFetch();
    const sender = resendSender(ENV, { fetchImpl, log: logger() });
    await sender.send({
      ...MESSAGE,
      to: 'evil@example.test',
      from: 'evil@example.test',
    } as ContactMessage);
    const body = bodyOf(calls[0]);
    expect(body.to).toBe(TO);
    expect(body.from).toBe('Portfolio <onboarding@resend.dev>');
  });

  it.each([
    ['CRLF', 'Ana\r\nBcc: x@example.test'],
    ['LF', 'Ana\nBcc: x@example.test'],
    ['tab', 'Ana\tBcc: x@example.test'],
    ['NUL', 'Ana\u0000Bcc: x@example.test'],
    ['line separator', `Ana${LINE_SEPARATOR}Bcc: x@example.test`],
  ])('turns a %s in the name into a space in the subject', async (_, name) => {
    const { fetchImpl, calls } = fakeFetch();
    const sender = resendSender(ENV, { fetchImpl, log: logger() });
    await sender.send({ ...MESSAGE, name });
    const { subject, text } = bodyOf(calls[0]);
    expect(subject).toBe(
      'Portfolio: message from Ana Bcc: x@example.test (EN)',
    );
    expect(text.split('\n')[0]).toBe('Name: Ana Bcc: x@example.test');
    for (const char of subject as string) {
      expect(char.charCodeAt(0)).toBeGreaterThan(0x1f);
      expect(char).not.toBe(LINE_SEPARATOR);
    }
  });

  it.each([403, 422, 429, 500])(
    'resolves false and logs only the status for an answer of %i',
    async (status) => {
      const { fetchImpl } = fakeFetch(
        () => new Response(`{"message":"${TO} ${KEY}"}`, { status }),
      );
      const log = logger();
      const sender = resendSender(ENV, { fetchImpl, log });
      await expect(sender.send(MESSAGE)).resolves.toBe(false);
      expect(log.error.mock.calls).toEqual([
        [`contact: Resend answered ${status}`],
      ]);
    },
  );

  it.each([
    ['a rejected request', () => new TypeError('fetch failed')],
    [
      'a timeout',
      () => new DOMException('The operation timed out', 'TimeoutError'),
    ],
  ])('resolves false for %s', async (_, makeError) => {
    const fetchImpl = (async () => {
      throw makeError();
    }) as typeof fetch;
    const log = logger();
    const sender = resendSender(ENV, { fetchImpl, log });
    await expect(sender.send(MESSAGE)).resolves.toBe(false);
    expect(log.error.mock.calls).toEqual([['contact: Resend request failed']]);
  });

  it.each([
    ['no key', { CONTACT_TO_EMAIL: TO }],
    ['a blank key', { RESEND_API_KEY: '   ', CONTACT_TO_EMAIL: TO }],
    ['an empty key', { RESEND_API_KEY: '', CONTACT_TO_EMAIL: TO }],
    ['no recipient', { RESEND_API_KEY: KEY }],
    ['a blank recipient', { RESEND_API_KEY: KEY, CONTACT_TO_EMAIL: ' ' }],
    ['nothing at all', {}],
  ])('resolves false without a request for %s', async (_, env) => {
    const { fetchImpl, calls } = fakeFetch();
    const log = logger();
    const sender = resendSender(env, { fetchImpl, log });
    await expect(sender.send(MESSAGE)).resolves.toBe(false);
    expect(calls).toEqual([]);
    expect(log.error.mock.calls).toEqual([
      ['contact: RESEND_API_KEY or CONTACT_TO_EMAIL is not set'],
    ]);
  });

  it('never logs the key, the recipient or a visitor value', async () => {
    const visitor = {
      name: 'Zebulon Quixote',
      email: 'zq@example.test',
      message: 'unique-message-7f3',
      locale: 'en',
    } as const;
    const replies: Array<() => Response | Promise<Response>> = [
      () => new Response('', { status: 500 }),
      () => {
        throw new Error(`${KEY} ${TO} ${visitor.email}`);
      },
    ];
    for (const reply of replies) {
      const { fetchImpl } = fakeFetch(reply);
      const log = logger();
      await resendSender(ENV, { fetchImpl, log }).send(visitor);
      const text = JSON.stringify(log.error.mock.calls);
      for (const secret of [KEY, TO, ...Object.values(visitor)]) {
        if (secret === 'en') continue;
        expect(text).not.toContain(secret);
      }
    }
    const log = logger();
    await resendSender({}, { log }).send(visitor);
    expect(JSON.stringify(log.error.mock.calls)).not.toContain(visitor.name);
  });
});

describe('pickSender', () => {
  it('sends for real from production, even without a commit sha', async () => {
    const { fetchImpl, calls } = fakeFetch();
    const sender = pickSender(
      { VERCEL_ENV: 'production', ...ENV },
      { fetchImpl, log: logger() },
    );
    await expect(sender.send(MESSAGE)).resolves.toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api.resend.com/emails');
  });

  it.each(['preview', 'development', 'staging', '', undefined])(
    'uses the test sender and sends nothing for VERCEL_ENV %j',
    async (kind) => {
      const { fetchImpl, calls } = fakeFetch();
      const sender = pickSender(
        { VERCEL_ENV: kind, ...ENV },
        { fetchImpl, log: logger() },
      );
      await expect(sender.send(MESSAGE)).resolves.toBe(true);
      expect(calls).toEqual([]);
    },
  );

  it('fails honestly, never succeeds, in production without a key', async () => {
    const { fetchImpl, calls } = fakeFetch();
    const log = logger();
    const sender = pickSender(
      { VERCEL_ENV: 'production', CONTACT_TO_EMAIL: TO },
      { fetchImpl, log },
    );
    await expect(sender.send(MESSAGE)).resolves.toBe(false);
    await expect(
      sender.send({ ...MESSAGE, email: TEST_FAILURE_EMAIL }),
    ).resolves.toBe(false);
    expect(calls).toEqual([]);
  });

  it('does not let the trigger address change a production send', async () => {
    const { fetchImpl, calls } = fakeFetch();
    const sender = pickSender(
      { VERCEL_ENV: 'production', ...ENV },
      { fetchImpl, log: logger() },
    );
    await expect(
      sender.send({ ...MESSAGE, email: TEST_FAILURE_EMAIL }),
    ).resolves.toBe(true);
    expect(calls).toHaveLength(1);
  });
});

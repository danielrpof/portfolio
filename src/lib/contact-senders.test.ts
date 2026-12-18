// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { ContactMessage } from './contact-send';
import {
  idempotencyKey,
  pickSender,
  resendSender,
  SENDER_ADDRESS,
  SENDER_FROM,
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
    expect(body.from).toBe(SENDER_FROM);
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

  it('sends the trimmed key and recipient when the variables are padded', async () => {
    const { fetchImpl, calls } = fakeFetch();
    const sender = resendSender(
      { RESEND_API_KEY: `  ${KEY}\n`, CONTACT_TO_EMAIL: `\t${TO} \r\n` },
      { fetchImpl, log: logger() },
    );
    await expect(sender.send(MESSAGE)).resolves.toBe(true);

    expect(calls).toHaveLength(1);
    const headers = new Headers(calls[0].init.headers);
    expect(headers.get('authorization')).toBe(`Bearer ${KEY}`);
    expect(bodyOf(calls[0]).to).toBe(TO);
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
    expect(body.from).toBe(SENDER_FROM);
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

  describe('idempotency key', () => {
    async function keyFor(message: ContactMessage) {
      const { fetchImpl, calls } = fakeFetch();
      await resendSender(ENV, { fetchImpl, log: logger() }).send(message);
      const headers = new Headers(calls[0].init.headers);
      return {
        key: headers.get('idempotency-key') ?? '',
        body: String(calls[0].init.body),
      };
    }

    it('equals the key of the exact body that was sent', async () => {
      const { key, body } = await keyFor(MESSAGE);
      expect(key).toBe(idempotencyKey(body));
      expect(key).toMatch(/^contact-form\/[0-9a-f]{64}$/);
      expect(key).toHaveLength(77);
      expect(key.length).toBeLessThan(256);
    });

    it('is the same for the same message and differs for any change', async () => {
      const first = (await keyFor(MESSAGE)).key;
      expect((await keyFor({ ...MESSAGE })).key).toBe(first);
      const changed: ContactMessage[] = [
        { ...MESSAGE, name: 'Ana B' },
        { ...MESSAGE, email: 'ANA@example.test' },
        { ...MESSAGE, message: 'Hello there!' },
        { ...MESSAGE, locale: 'es' },
      ];
      const keys = new Set([first]);
      for (const message of changed) keys.add((await keyFor(message)).key);
      expect(keys.size).toBe(changed.length + 1);
    });

    it('hashes the UTF-8 bytes, so bodies that differ in any character differ', () => {
      expect(idempotencyKey('caf\u00E9')).not.toBe(idempotencyKey('cafe'));
      expect(idempotencyKey('a')).toHaveLength(77);
    });
  });

  it('resolves false and logs only the status for a 409 on a reused key', async () => {
    const { fetchImpl } = fakeFetch(
      () =>
        new Response('{"name":"invalid_idempotent_request"}', { status: 409 }),
    );
    const log = logger();
    await expect(
      resendSender(ENV, { fetchImpl, log }).send(MESSAGE),
    ).resolves.toBe(false);
    expect(log.error.mock.calls).toEqual([['contact: Resend answered 409']]);
  });

  it('uses the named sender in the request', async () => {
    const { fetchImpl, calls } = fakeFetch();
    await resendSender(ENV, { fetchImpl, log: logger() }).send(MESSAGE);
    expect(bodyOf(calls[0]).from).toBe(SENDER_FROM);
    expect(SENDER_FROM).toContain(SENDER_ADDRESS);
  });

  describe('name cleaning', () => {
    it.each([
      ['a next-line control', 'Ana\u0085Maria', 'Ana Maria'],
      ['a right-to-left override', 'Evil\u202EName', 'EvilName'],
      ['an isolate and a mark', 'A\u2066b\u200Fc', 'Abc'],
      ['a paragraph separator', 'Ana\u2029Maria', 'Ana Maria'],
    ])('handles %s', async (_, name, expected) => {
      const { fetchImpl, calls } = fakeFetch();
      await resendSender(ENV, { fetchImpl, log: logger() }).send({
        ...MESSAGE,
        name,
      });
      const { subject, text } = bodyOf(calls[0]);
      expect(subject).toBe(`Portfolio: message from ${expected} (EN)`);
      expect(text.split('\n')[0]).toBe(`Name: ${expected}`);
    });

    it.each([
      ['a zero-width space', 'Ana\u200BMaria', 'AnaMaria'],
      ['a zero-width joiner', 'Ra\u200Dm', 'Ram'],
      ['a word joiner and a soft hyphen', 'A\u2060n\u00ADa', 'Ana'],
      ['a byte order mark inside the text', 'An\uFEFFa', 'Ana'],
      ['tag characters', 'Ana\u{E0041}\u{E007F}', 'Ana'],
    ])('removes format characters, here %s', async (_, name, expected) => {
      const { fetchImpl, calls } = fakeFetch();
      await resendSender(ENV, { fetchImpl, log: logger() }).send({
        ...MESSAGE,
        name,
      });
      const { subject, text } = bodyOf(calls[0]);
      expect(subject).toBe(`Portfolio: message from ${expected} (EN)`);
      expect(text.split('\n')[0]).toBe(`Name: ${expected}`);
    });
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
  it.each([
    { CONTACT_SENDER: 'test' },
    { VERCEL_ENV: 'production', CONTACT_SENDER: 'test' },
  ])('returns the test sender when the flag is exactly test: %j', (flag) => {
    expect(pickSender({ ...ENV, ...flag })).toBe(testSender);
  });

  it.each([
    ['no variables', {}],
    ['preview', { VERCEL_ENV: 'preview' }],
    ['production', { VERCEL_ENV: 'production' }],
    ['an empty flag', { CONTACT_SENDER: '' }],
    ['an upper-case flag', { CONTACT_SENDER: 'TEST' }],
    ['the flag true', { CONTACT_SENDER: 'true' }],
    ['the flag 1', { CONTACT_SENDER: '1' }],
    ['a flag with a leading space', { CONTACT_SENDER: ' test' }],
  ])('uses the real sender for %s', (_, env) => {
    expect(pickSender(env)).not.toBe(testSender);
  });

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

  it('fails honestly without a request when no variable is set', async () => {
    const { fetchImpl, calls } = fakeFetch();
    const sender = pickSender({}, { fetchImpl, log: logger() });
    await expect(sender.send(MESSAGE)).resolves.toBe(false);
    expect(calls).toEqual([]);
  });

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

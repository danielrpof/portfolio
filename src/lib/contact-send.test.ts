// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  handleContact,
  type ContactLog,
  type ContactMessage,
  type Sender,
} from './contact-send';

const VALUES = { name: 'Ana', email: 'ana@example.test', message: 'Hello' };

function form(fields: Record<string, string | File>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

function setup(send: Sender['send'] = async () => true) {
  const sent: ContactMessage[] = [];
  const sender: Sender = {
    send: async (message) => {
      sent.push(message);
      return send(message);
    },
  };
  const log = { warn: vi.fn(), error: vi.fn() } satisfies ContactLog;
  return { sender, sent, log };
}

const loggedText = (log: ContactLog & { warn: unknown; error: unknown }) =>
  JSON.stringify([
    (log.warn as ReturnType<typeof vi.fn>).mock.calls,
    (log.error as ReturnType<typeof vi.fn>).mock.calls,
  ]);

describe('handleContact', () => {
  it('sends a valid submission once, trimmed and with LF line breaks', async () => {
    const { sender, sent, log } = setup();
    const raw = {
      name: '  Ana ',
      email: ' ana@example.test  ',
      message: ' Line one\r\nLine two\rLine three \n',
    };
    const result = await handleContact(form({ ...raw, locale: 'es' }), {
      sender,
      log,
    });
    expect(result).toEqual({ status: 'sent', values: raw });
    expect(sent).toEqual([
      {
        name: 'Ana',
        email: 'ana@example.test',
        message: 'Line one\nLine two\nLine three',
        locale: 'es',
      },
    ]);
    expect(log.warn).not.toHaveBeenCalled();
    expect(log.error).not.toHaveBeenCalled();
  });

  it('answers failed when the sender declines, keeping the values', async () => {
    const { sender, log } = setup(async () => false);
    const result = await handleContact(form({ ...VALUES, locale: 'en' }), {
      sender,
      log,
    });
    expect(result).toEqual({ status: 'failed', values: VALUES });
  });

  it('answers failed and logs once when the sender throws', async () => {
    const { sender, log } = setup(async () => {
      throw new Error('boom: ana@example.test');
    });
    const result = await handleContact(form({ ...VALUES, locale: 'en' }), {
      sender,
      log,
    });
    expect(result).toEqual({ status: 'failed', values: VALUES });
    expect(log.error).toHaveBeenCalledTimes(1);
    expect(log.error).toHaveBeenCalledWith('contact: sender threw');
  });

  it('answers invalid with codes and sends nothing', async () => {
    const { sender, sent, log } = setup();
    const values = { name: '', email: 'nope', message: 'a'.repeat(5001) };
    const result = await handleContact(form({ ...values, locale: 'en' }), {
      sender,
      log,
    });
    expect(result).toEqual({
      status: 'invalid',
      values,
      errors: { name: 'empty', email: 'malformed', message: 'tooLong' },
    });
    expect(sent).toEqual([]);
  });

  it('treats a missing entry and a file entry as empty', async () => {
    const { sender, sent, log } = setup();
    const result = await handleContact(
      form({
        email: VALUES.email,
        message: new File(['hello'], 'hello.txt'),
        locale: 'en',
      }),
      { sender, log },
    );
    expect(result).toEqual({
      status: 'invalid',
      values: { name: '', email: VALUES.email, message: '' },
      errors: { name: 'empty', message: 'empty' },
    });
    expect(sent).toEqual([]);
  });

  it.each(['fr', 'EN', '', ' en', 'en '])(
    'answers failed without sending for the locale %j',
    async (locale) => {
      const { sender, sent, log } = setup();
      const result = await handleContact(form({ ...VALUES, locale }), {
        sender,
        log,
      });
      expect(result).toEqual({ status: 'failed', values: VALUES });
      expect(sent).toEqual([]);
    },
  );

  it('answers failed without sending when the locale is missing', async () => {
    const { sender, sent, log } = setup();
    const result = await handleContact(form(VALUES), { sender, log });
    expect(result).toEqual({ status: 'failed', values: VALUES });
    expect(sent).toEqual([]);
  });

  it('keeps no state between submissions', async () => {
    const { sender, sent, log } = setup();
    const first = form({ ...VALUES, locale: 'en' });
    const [a, b] = await Promise.all([
      handleContact(first, { sender, log }),
      handleContact(form({ ...VALUES, name: '', locale: 'en' }), {
        sender,
        log,
      }),
    ]);
    expect(a.status).toBe('sent');
    expect(b.status).toBe('invalid');
    expect(sent).toHaveLength(1);
  });

  describe('honeypot', () => {
    it.each(['x', ' ', 'https://spam.example.test'])(
      'honeypot value %j returns sent with only the name and sends nothing',
      async (refCode) => {
        const { sender, sent, log } = setup();
        const result = await handleContact(
          form({ ...VALUES, locale: 'en', ref_code: refCode }),
          { sender, log },
        );
        expect(result).toEqual({
          status: 'sent',
          values: { name: 'Ana', email: '', message: '' },
        });
        expect(sent).toEqual([]);
        expect(log.warn).toHaveBeenCalledTimes(1);
        expect(log.warn).toHaveBeenCalledWith('contact: honeypot hit');
        expect(log.error).not.toHaveBeenCalled();
      },
    );

    it('honeypot is checked before the locale and the validation', async () => {
      const { sender, sent, log } = setup();
      const result = await handleContact(
        form({ name: '', email: '', message: '', locale: 'fr', ref_code: 'x' }),
        { sender, log },
      );
      expect(result).toEqual({
        status: 'sent',
        values: { name: '', email: '', message: '' },
      });
      expect(sent).toEqual([]);
      expect(log.warn).toHaveBeenCalledWith('contact: honeypot hit');
    });

    it('an empty honeypot field is not a hit', async () => {
      const { sender, sent, log } = setup();
      const result = await handleContact(
        form({ ...VALUES, locale: 'en', ref_code: '' }),
        { sender, log },
      );
      expect(result.status).toBe('sent');
      expect(sent).toHaveLength(1);
      expect(log.warn).not.toHaveBeenCalled();
    });
  });

  it('never logs anything the visitor supplied', async () => {
    const secret = {
      name: 'Zebulon Quixote',
      email: 'zq@example.test',
      message: 'unique-message-7f3',
    };
    const runs: Array<[Record<string, string>, Sender['send']]> = [
      [{ ...secret, locale: 'en' }, async () => true],
      [{ ...secret, locale: 'en' }, async () => false],
      [
        { ...secret, locale: 'en' },
        async () => {
          throw new Error(`failed for ${secret.email}`);
        },
      ],
      [
        { ...secret, locale: 'en', ref_code: 'unique-honeypot-9c1' },
        async () => true,
      ],
      [{ ...secret, locale: 'fr' }, async () => true],
      [{ ...secret, email: 'bad', locale: 'en' }, async () => true],
    ];
    for (const [fields, send] of runs) {
      const { sender, log } = setup(send);
      await handleContact(form(fields), { sender, log });
      const text = loggedText(log);
      for (const value of [...Object.values(secret), 'unique-honeypot-9c1']) {
        expect(text).not.toContain(value);
      }
    }
  });
});

// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_FAILURE_EMAIL } from '@/lib/contact-senders';
import type { ContactState } from '@/lib/contact-send';
import { sendContact } from './actions';

const IDLE: ContactState = {
  status: 'idle',
  values: { name: '', email: '', message: '' },
};

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

describe('sendContact', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.stubEnv('CONTACT_SENDER', 'test');
    fetchSpy = vi.spyOn(globalThis, 'fetch');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('answers sent for a valid submission without any network request', async () => {
    const values = { name: 'Ana', email: 'ana@example.test', message: 'Hello' };
    const result = await sendContact(IDLE, form({ ...values, locale: 'en' }));
    expect(result).toEqual({ status: 'sent', values });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('answers failed for the test sender trigger address and echoes the values', async () => {
    const values = { name: 'Ana', email: TEST_FAILURE_EMAIL, message: 'Hello' };
    const result = await sendContact(IDLE, form({ ...values, locale: 'en' }));
    expect(result).toEqual({ status: 'failed', values });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('answers failed without any request when nothing switches the test sender on', async () => {
    vi.stubEnv('CONTACT_SENDER', '');
    vi.stubEnv('RESEND_API_KEY', '');
    vi.stubEnv('CONTACT_TO_EMAIL', '');
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const values = { name: 'Ana', email: 'ana@example.test', message: 'Hello' };
    const result = await sendContact(IDLE, form({ ...values, locale: 'en' }));
    expect(result).toEqual({ status: 'failed', values });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('answers invalid with an empty code per field for an empty form', async () => {
    const result = await sendContact(
      IDLE,
      form({ name: '', email: '', message: '', locale: 'en' }),
    );
    expect(result).toEqual({
      status: 'invalid',
      values: { name: '', email: '', message: '' },
      errors: { name: 'empty', email: 'empty', message: 'empty' },
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

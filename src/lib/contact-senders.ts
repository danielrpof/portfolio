import { createHash } from 'node:crypto';
import { cleanName } from '@/components/Contact/validate';
import type { ContactMessage, Sender } from './contact-send';

type Env = Readonly<Record<string, string | undefined>>;

// A reserved `.test` address. Only the test sender knows it, so it cannot fail
// anything in production.
export const TEST_FAILURE_EMAIL = 'send-failure@contact.test';

// Sends nothing. It reports a failure only for its own trigger address, so the
// failure state can be exercised without a network.
export const testSender: Sender = {
  async send(message) {
    return message.email.trim().toLowerCase() !== TEST_FAILURE_EMAIL;
  },
};

// Resend's shared test address. It delivers only to the account owner's own
// mailbox until a domain is verified.
export const SENDER_ADDRESS = 'onboarding@resend.dev';
export const SENDER_FROM = `Portfolio <${SENDER_ADDRESS}>`;
export const RESEND_TIMEOUT_MS = 8000;

// The key comes from the exact body, never from the page, which is statically
// generated and shared by every visitor. Hashing the body rather than chosen
// fields means a reused key can never carry a different payload, which Resend
// rejects with a 409.
export function idempotencyKey(body: string): string {
  return `contact-form/${createHash('sha256').update(body, 'utf8').digest('hex')}`;
}

// Never throws. A missing key or recipient, a refused request, a network error
// and a timeout all resolve false, so production can fail honestly but never
// reports a send that did not happen. Logs carry fixed text and a status code,
// never the key, the recipient or anything the visitor typed.
export function resendSender(
  env: Env,
  deps: { fetchImpl?: typeof fetch; log?: Pick<Console, 'error'> } = {},
): Sender {
  const { fetchImpl = fetch, log = console } = deps;
  return {
    async send(message: ContactMessage) {
      // Trimmed once, before the guard and the request, so a value pasted with a
      // trailing newline is used as intended instead of passing the guard and
      // then making `fetch` reject the header.
      const key = env.RESEND_API_KEY?.trim();
      const to = env.CONTACT_TO_EMAIL?.trim();
      if (!key || !to) {
        log.error('contact: RESEND_API_KEY or CONTACT_TO_EMAIL is not set');
        return false;
      }

      const name = cleanName(message.name);
      const language = message.locale.toUpperCase();
      try {
        const body = JSON.stringify({
          from: SENDER_FROM,
          to,
          // The REST API spells this field in snake case.
          reply_to: message.email,
          subject: `Portfolio: message from ${name} (${language})`,
          text: [
            `Name: ${name}`,
            `Email: ${message.email}`,
            `Language: ${language}`,
            '',
            message.message,
          ].join('\n'),
        });
        const response = await fetchImpl('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${key}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey(body),
          },
          body,
          signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
        });
        if (!response.ok) {
          log.error(`contact: Resend answered ${response.status}`);
          return false;
        }
        return true;
      } catch {
        log.error('contact: Resend request failed');
        return false;
      }
    },
  };
}

// The test sender runs only where it is switched on explicitly, with the exact
// value `test`. Everywhere else the real sender runs, and without its keys it
// fails honestly instead of thanking the visitor for a message that went nowhere.
export function pickSender(
  env: Env,
  deps: Parameters<typeof resendSender>[1] = {},
): Sender {
  return env.CONTACT_SENDER === 'test' ? testSender : resendSender(env, deps);
}

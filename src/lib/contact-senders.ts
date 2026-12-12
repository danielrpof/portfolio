import { getDeploymentKind } from './deploy-info';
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

// Control characters and line separators in the name would break the subject
// line, so they become spaces.
function singleLine(text: string): string {
  return text
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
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
      const key = env.RESEND_API_KEY;
      const to = env.CONTACT_TO_EMAIL;
      if (!key?.trim() || !to?.trim()) {
        log.error('contact: RESEND_API_KEY or CONTACT_TO_EMAIL is not set');
        return false;
      }

      const name = singleLine(message.name);
      const language = message.locale.toUpperCase();
      try {
        const response = await fetchImpl('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${key}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: 'Portfolio <onboarding@resend.dev>',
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
          }),
          signal: AbortSignal.timeout(8000),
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

// Real email goes out only from a production deployment.
export function pickSender(
  env: Env,
  deps: Parameters<typeof resendSender>[1] = {},
): Sender {
  return getDeploymentKind(env) === 'production'
    ? resendSender(env, deps)
    : testSender;
}

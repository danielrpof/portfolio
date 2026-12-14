'use server';

import { capFor } from '@/lib/contact-cap';
import { handleContact, type ContactState } from '@/lib/contact-send';
import { pickSender } from '@/lib/contact-senders';

// The previous state is ignored on purpose: it travels from the browser, so
// the result comes from the form data alone. The action never reads the locale
// from the route or translates anything, because the locale helpers throw
// inside a Server Action; the form sends its locale and the page turns codes
// into text. A server-action module may export only async functions, so
// constants and types live in the modules it imports.
export async function sendContact(
  _previous: ContactState,
  formData: FormData,
): Promise<ContactState> {
  const sender = pickSender(process.env);
  return handleContact(formData, {
    sender,
    log: console,
    cap: capFor(sender),
  });
}

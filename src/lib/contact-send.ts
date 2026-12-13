import {
  toLf,
  validateContact,
  type ContactValues,
  type FieldErrors,
} from '@/components/Contact/validate';
import { routing } from '@/i18n/routing';
import type { SendCap } from './contact-cap';

export type ContactState =
  | { status: 'idle'; values: ContactValues }
  | { status: 'invalid'; values: ContactValues; errors: FieldErrors }
  | { status: 'sent'; values: ContactValues }
  | { status: 'failed'; values: ContactValues };

export type ContactLocale = (typeof routing.locales)[number];

export type ContactMessage = ContactValues & { locale: ContactLocale };

// true means the message was handed over.
export type Sender = { send(message: ContactMessage): Promise<boolean> };

export type ContactLog = Pick<Console, 'warn' | 'error'>;

// A missing entry or a file is just empty.
function entry(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value : '';
}

function isLocale(value: string): value is ContactLocale {
  return (routing.locales as readonly string[]).includes(value);
}

// Every entry is untrusted input, including the locale and the honeypot. Only
// fixed text reaches the log, never anything the visitor supplied. The order is
// honeypot, locale, validation, cap, send: only a submission that would reach
// the sender takes a slot, and a send the provider declines still takes one.
export async function handleContact(
  formData: FormData,
  deps: { sender: Sender; log: ContactLog; cap: SendCap },
): Promise<ContactState> {
  const values: ContactValues = {
    name: entry(formData, 'name'),
    email: entry(formData, 'email'),
    message: entry(formData, 'message'),
  };

  // Honeypot: a real visitor never sees this field, so any value is a bot. It
  // gets the normal thank-you (which greets by name) and nothing is sent.
  if (entry(formData, 'ref_code') !== '') {
    deps.log.warn('contact: honeypot hit');
    return {
      status: 'sent',
      values: { name: values.name, email: '', message: '' },
    };
  }

  // A forged locale has no visible field to flag, so it gets the generic
  // failure with the input kept.
  const locale = entry(formData, 'locale');
  if (!isLocale(locale)) return { status: 'failed', values };

  const errors = validateContact(values);
  if (Object.keys(errors).length > 0) {
    return { status: 'invalid', values, errors };
  }

  if (!deps.cap.tryTake()) {
    deps.log.warn('contact: send cap reached');
    return { status: 'failed', values };
  }

  try {
    const sent = await deps.sender.send({
      name: values.name.trim(),
      email: values.email.trim(),
      message: toLf(values.message).trim(),
      locale,
    });
    return { status: sent ? 'sent' : 'failed', values };
  } catch {
    deps.log.error('contact: sender threw');
    return { status: 'failed', values };
  }
}

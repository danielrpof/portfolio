import {
  expect,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import en from '../src/messages/en.json';
import es from '../src/messages/es.json';

// Shared contact form helpers. This file is not a spec, so Playwright does not
// collect it.

export const messages = { en, es };
export type Locale = 'en' | 'es';

export type ContactInput = { name: string; email: string; message: string };

export function contactForm(page: Page): Locator {
  return page.locator('form[data-contact-form]');
}

// The fields are found by their visible label, exactly as a person finds them.
export async function fillContact(
  page: Page,
  locale: Locale,
  { name, email, message }: ContactInput,
) {
  const labels = messages[locale].Contact.fields;
  const form = contactForm(page);
  await form.getByLabel(labels.name, { exact: true }).fill(name);
  await form.getByLabel(labels.email, { exact: true }).fill(email);
  await form.getByLabel(labels.message, { exact: true }).fill(message);
}

// The form carries `data-hydrated` only once its script has run, and the
// server's HTML never has it. A test that clicks Send before this would take
// the full-page path and then assert the in-place one.
export async function waitForHydration(page: Page) {
  await expect(contactForm(page)).toHaveAttribute('data-hydrated', '');
}

export function sendButton(page: Page, locale: Locale): Locator {
  return contactForm(page).getByRole('button', {
    name: messages[locale].Contact.send,
    exact: true,
  });
}

// Presses Send and returns the answer to the one post it makes. On the
// full-page path the answer is a new page, so wait for it to load.
export async function submitContact(
  page: Page,
  locale: Locale,
): Promise<Response> {
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST'),
    sendButton(page, locale).click(),
  ]);
  await page.waitForLoadState('load');
  return response;
}

// The honeypot sits off-screen, so `fill` would fail its actionability checks;
// the value is set straight on the element.
export async function setHoneypot(page: Page, value: string) {
  await page
    .locator('#contact-ref-code')
    .evaluate((input: HTMLInputElement, text) => {
      input.value = text;
    }, value);
}

// Takes the browser's own length limits away, so the server's checks are the
// only thing between the input and the answer.
export async function dropMaxLength(page: Page) {
  await contactForm(page)
    .locator('input[maxlength], textarea[maxlength]')
    .evaluateAll((controls) => {
      for (const control of controls) control.removeAttribute('maxlength');
    });
}

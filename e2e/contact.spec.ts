import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page, type Route } from '@playwright/test';
import { TEST_FAILURE_EMAIL } from '../src/lib/contact-senders';
import { sections } from '../src/lib/sections';
import { siteConfig } from '../src/lib/site-config';
import {
  contactForm,
  dropMaxLength,
  fillContact,
  messages,
  sendButton,
  setHoneypot,
  submitContact,
  waitForHydration,
  type Locale,
} from './contact-helpers';

const locales = ['en', 'es'] as const;

const valid = {
  name: 'Ana',
  email: 'ana@example.test',
  message: 'Hello',
};

const errorIds = {
  name: 'contact-name-error',
  email: 'contact-email-error',
  message: 'contact-message-error',
} as const;

function text(template: string, values: Record<string, string | number>) {
  return Object.entries(values).reduce(
    (out, [key, value]) => out.replace(`{${key}}`, String(value)),
    template,
  );
}

function nextDir() {
  return path.join(
    path.dirname(test.info().config.configFile ?? process.cwd()),
    '.next',
  );
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

// A value set on the window survives only while the document is the same one,
// so finding it afterwards proves nothing was loaded again.
async function markWindow(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { __kept?: boolean }).__kept = true;
  });
}

async function windowKept(page: Page): Promise<boolean> {
  return page.evaluate(
    () => (window as unknown as { __kept?: boolean }).__kept === true,
  );
}

// Every POST the page makes, with the headers it carried.
function recordPosts(page: Page): Array<Record<string, string>> {
  const posts: Array<Record<string, string>> = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') posts.push(request.headers());
  });
  return posts;
}

const frameworkErrorText =
  /application error|unhandled runtime error|this page couldn.t load|internal server error/i;

// Exactly the expected state is on screen, and nothing else: the thank-you
// with no form, or the form with the one named notice (the reply-time line,
// the failure message or the rejected-call message) and neither of the others.
type Shown = 'reply' | 'failure' | 'rejected' | 'thanks';

async function expectOneOfEach(page: Page, locale: Locale, expected: Shown) {
  const c = messages[locale].Contact;
  const form = contactForm(page);
  const thanks = page.locator('#contact-thanks');
  if (expected === 'thanks') {
    await expect(thanks).toBeVisible();
    await expect(form).toBeHidden();
    return;
  }
  const notices = {
    reply: form.getByText(c.replyTime, { exact: true }),
    failure: page.locator('#contact-failure'),
    rejected: page.locator('#contact-rejected'),
  };
  const strings = {
    reply: c.replyTime,
    failure: c.failure,
    rejected: c.rejected,
  };
  await expect(form).toBeVisible();
  await expect(thanks).toBeHidden();
  await expect(notices[expected]).toBeVisible();
  await expect(notices[expected]).toHaveText(strings[expected]);
  for (const other of ['reply', 'failure', 'rejected'] as const) {
    if (other !== expected) await expect(notices[other]).toBeHidden();
  }
}

for (const locale of locales) {
  const c = messages[locale].Contact;

  test.describe(`/${locale} contact fields and direct links`, () => {
    test.use({ javaScriptEnabled: false });

    test('the form carries the planned fields and attributes', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const form = contactForm(page);

      await expect(form.getByText(c.hint, { exact: true })).toBeVisible();
      await expect(
        form.locator('label[for^="contact-"]:not([for="contact-ref-code"])'),
      ).toHaveCount(3);

      const name = form.getByLabel(c.fields.name, { exact: true });
      const email = form.getByLabel(c.fields.email, { exact: true });
      const message = form.getByLabel(c.fields.message, { exact: true });
      await expect(name).toBeVisible();
      await expect(email).toBeVisible();
      await expect(message).toBeVisible();

      await expect(name).toHaveAttribute('type', 'text');
      await expect(name).toHaveAttribute('autocomplete', 'name');
      await expect(name).toHaveAttribute('maxlength', '100');
      await expect(name).toHaveAttribute('enterkeyhint', 'next');
      await expect(name).toHaveAttribute('spellcheck', 'false');
      await expect(name).toHaveAttribute('required', '');

      await expect(email).toHaveAttribute('type', 'email');
      await expect(email).toHaveAttribute('autocomplete', 'email');
      await expect(email).toHaveAttribute('maxlength', '254');
      await expect(email).toHaveAttribute('enterkeyhint', 'next');
      await expect(email).toHaveAttribute('spellcheck', 'false');
      await expect(email).toHaveAttribute('required', '');

      await expect(message).toHaveAttribute('maxlength', '5000');
      await expect(message).toHaveAttribute('required', '');
      await expect(message).not.toHaveAttribute('enterkeyhint', /.*/);

      await expect(page.locator('#contact [placeholder]')).toHaveCount(0);
      await expect(form).toHaveAttribute('novalidate', '');
      await expect(form.locator('input[name="locale"]')).toHaveValue(locale);
      await expect(form).toHaveAttribute(
        'action',
        new RegExp(`/${locale}\\?contact$`),
      );

      const status = page.locator('#contact [role="status"]');
      await expect(status).toHaveCount(1);
      await expect(status).toBeEmpty();
      await expect(page.locator('#contact [role="alert"]')).toHaveCount(0);
      await expect(page.locator('#contact [aria-live]')).toHaveCount(0);
    });

    test('the privacy note is plain text in the form, before the first field', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const form = contactForm(page);
      const note = form.locator('#contact-privacy');

      await expect(note).toHaveText(c.privacy);
      await expect(note).toBeVisible();
      await expect(note.locator('a, svg, img')).toHaveCount(0);
      const order = await page.evaluate(() => {
        const note = document.getElementById('contact-privacy')!;
        const hint = note.previousElementSibling!;
        const label = document.querySelector('form[data-contact-form] label')!;
        const failure = document.getElementById('contact-failure')!;
        const after = (a: Element, b: Element) =>
          !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
        return {
          afterHint: after(hint, note),
          beforeFirstLabel: after(note, label),
          sameParentAsFailure: note.parentElement === failure.parentElement,
        };
      });
      expect(order).toEqual({
        afterHint: true,
        beforeFirstLabel: true,
        sameParentAsFailure: false,
      });
    });

    test('the direct links are three fixed items', async ({ page }) => {
      await page.goto(`/${locale}`);
      const direct = page.locator('#contact h3', {
        hasText: c.direct.heading,
      });
      await expect(direct).toHaveCount(1);
      const list = page.locator('#contact ul');
      await expect(list.locator('li')).toHaveCount(3);

      const email = list.getByRole('link', {
        name: c.direct.email,
        exact: true,
      });
      await expect(email).toHaveText(c.direct.email);
      await expect(email).toHaveAttribute('href', '#contact');

      const newTab = messages[locale].Proof.newTab;
      const linkedin = list.locator('a[target="_blank"]').nth(0);
      const github = list.locator('a[target="_blank"]').nth(1);
      await expect(list.locator('a[target="_blank"]')).toHaveCount(2);
      await expect(linkedin).toHaveAttribute(
        'href',
        siteConfig.social.linkedin,
      );
      await expect(github).toHaveAttribute('href', siteConfig.social.github);
      for (const link of [linkedin, github]) {
        await expect(link).toHaveAttribute('rel', /noopener/);
        await expect(link).toHaveAccessibleName(
          new RegExp(`${newTab.replace(/[()]/g, '\\$&')}$`),
        );
        await expect(link.locator('[translate="no"]')).toHaveCount(1);
      }
      await expect(linkedin).toContainText(c.direct.linkedin);
      await expect(github).toContainText(c.direct.github);
    });
  });

  test.describe(`/${locale} contact honeypot is hidden`, () => {
    test('it sits off-screen and is unreachable', async ({ page }) => {
      await page.goto(`/${locale}`);
      const input = page.locator('#contact-ref-code');
      await expect(input).toHaveAttribute('name', 'ref_code');
      await expect(input).toHaveAttribute('tabindex', '-1');
      await expect(input).toHaveAttribute('autocomplete', 'off');
      await expect(input).not.toHaveAttribute('hidden', /.*/);
      await expect(page.locator('label[for="contact-ref-code"]')).toHaveCount(
        1,
      );

      const facts = await input.evaluate((el) => {
        const wrapper = el.closest('[aria-hidden="true"]');
        const style = wrapper ? getComputedStyle(wrapper) : null;
        const own = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        return {
          wrapped: Boolean(wrapper),
          display: style?.display,
          visibility: style?.visibility,
          ownDisplay: own.display,
          ownVisibility: own.visibility,
          right: box.right,
        };
      });
      expect(facts.wrapped).toBe(true);
      expect(facts.display).not.toBe('none');
      expect(facts.visibility).not.toBe('hidden');
      expect(facts.ownDisplay).not.toBe('none');
      expect(facts.ownVisibility).not.toBe('hidden');
      expect(facts.right).toBeLessThan(0);
    });
  });

  test.describe(`/${locale} contact with JavaScript on`, () => {
    test('a valid message is sent in place', async ({ page }) => {
      await page.goto(`/${locale}`);
      await waitForHydration(page);
      await markWindow(page);
      const posts = recordPosts(page);

      await fillContact(page, locale, valid);
      await sendButton(page, locale).click();

      const thanks = page.locator('#contact-thanks');
      await expect(thanks).toBeFocused();
      await expect(thanks).toHaveText(text(c.thanks.title, { name: 'Ana' }));
      await expect(contactForm(page)).toHaveAttribute('inert', '');
      expect(await windowKept(page)).toBe(true);
      expect(posts).toHaveLength(1);
      expect(posts[0]).toHaveProperty('next-action');
    });

    // The three ways the action call itself can be rejected: the connection
    // drops, the platform answers with an error page, or it refuses the call.
    const rejections: ReadonlyArray<
      readonly [string, (route: Route) => unknown]
    > = [
      ['is aborted', (route) => route.abort()],
      [
        'is answered with a server error',
        (route) =>
          route.fulfill({
            status: 500,
            contentType: 'text/html',
            body: '<html><body>Internal Server Error</body></html>',
          }),
      ],
      [
        'is answered with a rate limit refusal',
        (route) =>
          route.fulfill({
            status: 429,
            contentType: 'text/html',
            body: '<html><body>Too Many Requests</body></html>',
          }),
      ],
    ];

    for (const [label, answer] of rejections) {
      test(`a send that ${label} keeps the input and suggests reloading`, async ({
        page,
      }) => {
        await page.goto(`/${locale}`);
        await waitForHydration(page);
        await markWindow(page);
        await page.route(`**/${locale}`, (route) =>
          route.request().method() === 'POST'
            ? answer(route)
            : route.continue(),
        );

        await fillContact(page, locale, valid);
        await sendButton(page, locale).click();

        const rejected = page.locator('#contact-rejected');
        await expect(rejected).toBeVisible();
        await expect(rejected).toHaveText(c.rejected);
        await expect(rejected).toBeFocused();
        await expect(rejected).toHaveAttribute('tabindex', '-1');
        await expect(rejected).not.toHaveAttribute('role', /.*/);
        await expect(rejected).not.toHaveAttribute('aria-live', /.*/);
        await expect(page.locator('#contact-failure')).not.toBeVisible();
        await expect(page.locator('#contact [role="status"]')).toBeEmpty();
        await expect(page.locator('#contact-name')).toHaveValue(valid.name);
        await expect(page.locator('#contact-email')).toHaveValue(valid.email);
        await expect(page.locator('#contact-message')).toHaveValue(
          valid.message,
        );
        await expect(sendButton(page, locale)).toBeEnabled();
        await expect(page.locator('#contact-privacy')).toBeVisible();
        await expectOneOfEach(page, locale, 'rejected');
        expect(await windowKept(page)).toBe(true);
        await expect(page.locator('body')).not.toContainText(
          frameworkErrorText,
        );

        await page.unroute(`**/${locale}`);
        await waitForHydration(page);
        await sendButton(page, locale).click();
        await expect(page.locator('#contact-thanks')).toBeFocused();
      });
    }

    for (const [label, hidden] of [
      ['U+0085', '\u0085'],
      ['U+202E', '\u202e'],
    ] as const) {
      test(`an address with ${label} gets the characters message and sends nothing`, async ({
        page,
      }) => {
        await page.goto(`/${locale}`);
        await waitForHydration(page);
        await markWindow(page);
        const posts = recordPosts(page);

        await fillContact(page, locale, {
          ...valid,
          email: `ana${hidden}@example.test`,
        });
        await sendButton(page, locale).click();

        await expect(page.locator(`#${errorIds.email}`)).toHaveText(
          c.errors.email.characters,
        );
        await expect(page.locator('#contact-email')).toHaveAttribute(
          'aria-invalid',
          'true',
        );
        await expect(page.locator('#contact-email')).toBeFocused();
        await expect(page.locator('#contact p[id$="-error"]')).toHaveCount(1);
        expect(await windowKept(page)).toBe(true);
        expect(posts).toHaveLength(0);
      });
    }

    test('an invalid submit is caught in the browser', async ({ page }) => {
      await page.goto(`/${locale}`);
      await waitForHydration(page);
      await markWindow(page);
      const posts = recordPosts(page);

      await sendButton(page, locale).click();

      for (const field of ['name', 'email', 'message'] as const) {
        await expect(page.locator(`#${errorIds[field]}`)).toHaveText(
          c.errors[field].empty,
        );
        await expect(page.locator(`#contact-${field}`)).toHaveAttribute(
          'aria-invalid',
          'true',
        );
      }
      await expect(page.locator('#contact-name')).toBeFocused();
      expect(await windowKept(page)).toBe(true);
      expect(posts).toHaveLength(0);

      // Nothing is flagged before a first submit, even on blur.
      await page.goto(`/${locale}`);
      await waitForHydration(page);
      await page.locator('#contact-email').fill('not-an-email');
      await page.locator('#contact-email').blur();
      await expect(page.locator('#contact [aria-invalid]')).toHaveCount(0);
      await expect(page.locator('#contact p[id$="-error"]')).toHaveCount(0);
    });

    test('a fixed field clears its own error', async ({ page }) => {
      await page.goto(`/${locale}`);
      await waitForHydration(page);
      await sendButton(page, locale).click();
      await expect(page.locator(`#${errorIds.name}`)).toBeVisible();

      // The slot under the field, which is there whether or not it has a message.
      const slot = page.locator('#contact-name + div');
      const before = await slot.boundingBox();

      await page.locator('#contact-name').pressSequentially('Ana');

      await expect(page.locator(`#${errorIds.name}`)).toHaveCount(0);
      const name = page.locator('#contact-name');
      await expect(name).not.toHaveAttribute('aria-invalid', /.*/);
      await expect(name).not.toHaveAttribute('aria-describedby', /.*/);
      for (const field of ['email', 'message'] as const) {
        await expect(page.locator(`#${errorIds[field]}`)).toHaveText(
          c.errors[field].empty,
        );
        await expect(page.locator(`#contact-${field}`)).toHaveAttribute(
          'aria-invalid',
          'true',
        );
      }
      const after = await slot.boundingBox();
      expect(after?.height).toBe(before?.height);
    });

    test('sending shows a disabled button and announces it', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await waitForHydration(page);
      await fillContact(page, locale, valid);

      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(`**/${locale}`, async (route) => {
        if (route.request().method() !== 'POST') return route.continue();
        await gate;
        return route.continue();
      });

      const button = sendButton(page, locale);
      const idle = await button.boundingBox();
      await button.click();

      const sending = contactForm(page).getByRole('button', {
        name: c.sending,
        exact: true,
      });
      await expect(sending).toBeDisabled();
      const busy = await sending.boundingBox();
      expect(Math.abs((busy?.width ?? 0) - (idle?.width ?? 0))).toBeLessThan(
        0.5,
      );
      await expect(page.locator('#contact [role="status"]')).toHaveText(
        c.sending,
      );
      await expect(page.locator('#contact-message')).toBeEditable();

      release();
      await expect(page.locator('#contact-thanks')).toBeFocused();
      await expect(page.locator('#contact [role="status"]')).toBeEmpty();
    });

    test('a double click sends once', async ({ page }) => {
      await page.goto(`/${locale}`);
      await waitForHydration(page);
      const posts = recordPosts(page);
      await fillContact(page, locale, valid);

      await sendButton(page, locale).dblclick();

      await expect(page.locator('#contact-thanks')).toBeFocused();
      expect(posts).toHaveLength(1);
      expect(posts[0]).toHaveProperty('next-action');
    });

    test('a failed send keeps the input', async ({ page }) => {
      await page.goto(`/${locale}`);
      await waitForHydration(page);
      const input = { ...valid, email: TEST_FAILURE_EMAIL };
      await fillContact(page, locale, input);

      const notice = page.locator('#contact-failure').locator('..');
      const idle = await notice.boundingBox();
      await sendButton(page, locale).click();

      const failure = page.locator('#contact-failure');
      await expect(failure).toBeVisible();
      await expect(failure).toHaveText(c.failure);
      await expect(failure).toBeFocused();
      await expect(page.locator('#contact-rejected')).not.toBeVisible();
      await expect(page.locator('#contact-name')).toHaveValue(input.name);
      await expect(page.locator('#contact-email')).toHaveValue(input.email);
      await expect(page.locator('#contact-message')).toHaveValue(input.message);
      const after = await notice.boundingBox();
      expect(after?.height).toBe(idle?.height);
    });

    test('a filled honeypot still thanks the sender', async ({ page }) => {
      await page.goto(`/${locale}`);
      await waitForHydration(page);
      await fillContact(page, locale, { ...valid, email: TEST_FAILURE_EMAIL });
      await setHoneypot(page, 'https://spam.example');
      await sendButton(page, locale).click();
      await expect(page.locator('#contact-thanks')).toBeFocused();
      await expect(page.locator('#contact-failure')).toBeHidden();
    });

    test('Send another message returns an empty form', async ({ page }) => {
      await page.goto(`/${locale}`);
      await waitForHydration(page);
      await markWindow(page);
      await fillContact(page, locale, valid);
      await sendButton(page, locale).click();
      await expect(page.locator('#contact-thanks')).toBeFocused();

      await page
        .getByRole('link', { name: c.thanks.another, exact: true })
        .click();

      await expect(page.locator('#contact-thanks')).toHaveCount(0);
      expect(await windowKept(page)).toBe(true);
      await expect(page.locator('#contact-name')).toHaveValue('');
      await expect(page.locator('#contact-email')).toHaveValue('');
      await expect(page.locator('#contact-message')).toHaveValue('');
      await expect(page.locator('#contact-name')).toBeFocused();
      await expect(contactForm(page)).not.toHaveAttribute('inert', /.*/);
    });

    test('the thank-you arrives with motion when it is allowed', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await waitForHydration(page);
      await fillContact(page, locale, valid);
      await sendButton(page, locale).click();

      const thanks = page.locator('#contact-thanks').locator('..');
      await expect(thanks).toHaveAttribute('data-arrived', '');
      await expect(thanks).toHaveCSS('animation-name', /thanks-in/);
    });
  });

  test.describe(`/${locale} contact with JavaScript on and reduced motion`, () => {
    test.use({ reducedMotion: 'reduce' });

    test('the thank-you does not animate', async ({ page }) => {
      await page.goto(`/${locale}`);
      await waitForHydration(page);
      await fillContact(page, locale, valid);
      await sendButton(page, locale).click();

      const thanks = page.locator('#contact-thanks').locator('..');
      await expect(thanks).toHaveAttribute('data-arrived', '');
      await expect(thanks).toHaveCSS('animation-name', 'none');
      expect(await thanks.evaluate((el) => el.getAnimations().length)).toBe(0);
    });
  });

  test.describe(`/${locale} contact without JavaScript`, () => {
    test.use({ javaScriptEnabled: false });

    test('a valid message lands on the thank-you', async ({ page }) => {
      await page.goto(`/${locale}`);
      await fillContact(page, locale, valid);
      const response = await submitContact(page, locale);

      expect(response.status()).toBe(200);
      await expect(page).toHaveURL(new RegExp(`/${locale}\\?contact$`));
      const thanks = page.locator('#contact-thanks');
      await expect(thanks).toBeFocused();
      await expect(thanks).toHaveText(text(c.thanks.title, { name: 'Ana' }));
      await expect(contactForm(page)).toHaveAttribute('inert', '');
      await expectOneOfEach(page, locale, 'thanks');
    });

    test('an empty send shows the three empty messages and focuses Name', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await submitContact(page, locale);

      const fields = ['name', 'email', 'message'] as const;
      for (const field of fields) {
        const control = page.locator(`#contact-${field}`);
        await expect(control).toHaveAttribute('aria-invalid', 'true');
        await expect(control).toHaveAttribute(
          'aria-describedby',
          errorIds[field],
        );
        await expect(page.locator(`#${errorIds[field]}`)).toHaveText(
          c.errors[field].empty,
        );
      }
      await expect(page.locator('#contact-name')).toBeFocused();
      await expectOneOfEach(page, locale, 'reply');
    });

    test('only the invalid field is flagged', async ({ page }) => {
      await page.goto(`/${locale}`);
      await fillContact(page, locale, { ...valid, email: 'not-an-email' });
      await submitContact(page, locale);

      const email = page.locator('#contact-email');
      await expect(email).toHaveAttribute('aria-invalid', 'true');
      await expect(email).toHaveAttribute('aria-describedby', errorIds.email);
      await expect(page.locator(`#${errorIds.email}`)).toHaveText(
        c.errors.email.malformed,
      );
      await expect(email).toHaveValue('not-an-email');
      await expect(email).toBeFocused();
      for (const field of ['name', 'message'] as const) {
        const control = page.locator(`#contact-${field}`);
        await expect(control).not.toHaveAttribute('aria-invalid', /.*/);
        await expect(control).not.toHaveAttribute('aria-describedby', /.*/);
      }
      await expect(page.locator('#contact p[id$="-error"]')).toHaveCount(1);
    });

    test('the server rejects what the browser would have blocked', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const name = 'n'.repeat(101);
      const email = 'a'.repeat(255 - '@example.test'.length) + '@example.test';
      const message = 'm'.repeat(5001);
      expect(email).toHaveLength(255);
      await dropMaxLength(page);
      await fillContact(page, locale, { name, email, message });
      await submitContact(page, locale);

      await expect(page.locator(`#${errorIds.name}`)).toHaveText(
        text(c.errors.name.tooLong, { max: 100 }),
      );
      await expect(page.locator(`#${errorIds.email}`)).toHaveText(
        text(c.errors.email.tooLong, { max: 254 }),
      );
      await expect(page.locator(`#${errorIds.message}`)).toHaveText(
        text(c.errors.message.tooLong, { max: 5000 }),
      );
      await expect(page.locator('#contact-name')).toHaveValue(name);
      await expect(page.locator('#contact-email')).toHaveValue(email);
      await expect(page.locator('#contact-message')).toHaveValue(message);
    });

    test('a value at its cap is accepted', async ({ page }) => {
      await page.goto(`/${locale}`);
      await fillContact(page, locale, {
        name: 'n'.repeat(100),
        email: 'a'.repeat(254 - '@example.test'.length) + '@example.test',
        message: 'm'.repeat(5000),
      });
      await submitContact(page, locale);
      await expect(page.locator('#contact-thanks')).toBeFocused();
    });

    test('a malformed email gets the malformed message when bypassed', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await fillContact(page, locale, { ...valid, email: 'a@b' });
      await submitContact(page, locale);
      await expect(page.locator(`#${errorIds.email}`)).toHaveText(
        c.errors.email.malformed,
      );
    });

    for (const [label, hidden] of [
      ['U+0085', '\u0085'],
      ['U+202E', '\u202e'],
    ] as const) {
      test(`the server answers an address with ${label} with the characters message`, async ({
        page,
      }) => {
        await page.goto(`/${locale}`);
        await fillContact(page, locale, {
          ...valid,
          email: `ana${hidden}@example.test`,
        });
        await submitContact(page, locale);

        await expect(page.locator(`#${errorIds.email}`)).toHaveText(
          c.errors.email.characters,
        );
        await expect(page.locator('#contact-email')).toBeFocused();
        await expect(page.locator('#contact p[id$="-error"]')).toHaveCount(1);
      });
    }

    test('an address with a hidden character and no at sign gets only the characters message', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await fillContact(page, locale, { ...valid, email: 'ana\u202e' });
      await submitContact(page, locale);

      await expect(page.locator(`#${errorIds.email}`)).toHaveText(
        c.errors.email.characters,
      );
    });

    test('an address without an at sign still gets the malformed message', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await fillContact(page, locale, { ...valid, email: 'ana.example.test' });
      await submitContact(page, locale);

      await expect(page.locator(`#${errorIds.email}`)).toHaveText(
        c.errors.email.malformed,
      );
    });

    test('a send failure keeps the input and focuses the message', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const input = { ...valid, email: TEST_FAILURE_EMAIL };
      await fillContact(page, locale, input);
      await submitContact(page, locale);

      const failure = page.locator('#contact-failure');
      await expect(failure).toBeVisible();
      await expect(failure).toHaveText(c.failure);
      await expect(failure).toBeFocused();
      await expect(
        contactForm(page).getByText(c.replyTime, { exact: true }),
      ).toHaveCSS('visibility', 'hidden');
      await expect(page.locator('#contact-name')).toHaveValue(input.name);
      await expect(page.locator('#contact-email')).toHaveValue(input.email);
      await expect(page.locator('#contact-message')).toHaveValue(input.message);
      await expectOneOfEach(page, locale, 'failure');
    });

    test('a filled honeypot still shows the thank-you, nothing is sent', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await fillContact(page, locale, {
        ...valid,
        email: TEST_FAILURE_EMAIL,
      });
      await setHoneypot(page, 'https://spam.example');
      await submitContact(page, locale);
      await expect(page.locator('#contact-thanks')).toBeFocused();
      await expect(page.locator('#contact-failure')).toBeHidden();

      await page.goto(`/${locale}`);
      await fillContact(page, locale, {
        ...valid,
        email: TEST_FAILURE_EMAIL,
      });
      await submitContact(page, locale);
      await expect(page.locator('#contact-failure')).toBeVisible();
      await expect(page.locator('#contact-thanks')).toHaveCount(0);
    });

    test('a message typed over several lines succeeds', async ({ page }) => {
      await page.goto(`/${locale}`);
      await fillContact(page, locale, {
        ...valid,
        message: 'First line\nSecond line\n\nFourth line',
      });
      await submitContact(page, locale);
      await expect(page.locator('#contact-thanks')).toBeFocused();
    });

    test('Send another message returns an empty, idle form', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await fillContact(page, locale, valid);
      await submitContact(page, locale);

      const another = page.getByRole('link', {
        name: c.thanks.another,
        exact: true,
      });
      await expect(another).toHaveAttribute('href', `/${locale}#contact`);
      await another.click();
      await page.waitForLoadState('load');

      await expect(page.locator('#contact-thanks')).toHaveCount(0);
      const form = contactForm(page);
      await expect(form).not.toHaveAttribute('inert', /.*/);
      await expect(form.getByLabel(c.fields.name, { exact: true })).toHaveValue(
        '',
      );
      await expect(
        form.getByLabel(c.fields.email, { exact: true }),
      ).toHaveValue('');
      await expect(
        form.getByLabel(c.fields.message, { exact: true }),
      ).toHaveValue('');
      await expect(sendButton(page, locale)).toBeVisible();
      await expectOneOfEach(page, locale, 'reply');
    });

    test('a full-page thank-you does not animate', async ({ page }) => {
      await page.goto(`/${locale}`);
      await fillContact(page, locale, valid);
      await submitContact(page, locale);

      const thanks = page.locator('#contact-thanks').locator('..');
      await expect(thanks).toBeVisible();
      await expect(thanks).not.toHaveAttribute('data-arrived', /.*/);
      await expect(thanks).toHaveCSS('animation-name', 'none');
    });

    test('the reply-time line reads the same in the thank-you', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await fillContact(page, locale, valid);
      await submitContact(page, locale);
      await expect(page.locator('#contact-thanks + p')).toHaveText(c.replyTime);
    });

    // A POST renders the whole page at request time, not from the build, so
    // every section must still be there after one.
    test('the answer to a post is the whole homepage', async ({ page }) => {
      await page.goto(`/${locale}`);
      await fillContact(page, locale, valid);
      await submitContact(page, locale);

      for (const { id } of sections) {
        await expect(page.locator(`#${id}`), `section ${id}`).toHaveCount(1);
      }
      await expect(page.getByRole('banner')).toBeVisible();
      await expect(page.getByRole('contentinfo')).toBeVisible();
      await expect(page.locator('h1')).toHaveCount(1);
    });
  });

  test.describe(`/${locale} contact layout`, () => {
    const fontsReady = (page: Page) =>
      page.evaluate(() => document.fonts.ready.then(() => true));

    // The form block and the Direct links block are the two entrance cells of
    // the section, in DOM order.
    const blocks = (page: Page) =>
      page.evaluate(() => {
        const form = document.querySelector('form[data-contact-form]')!;
        const formBlock = form.closest('[data-entrance-item]')!;
        const direct = [...document.querySelectorAll('#contact h3')]
          .find((h) => h.closest('[data-entrance-item]') !== formBlock)!
          .closest('[data-entrance-item]')!;
        const heading = direct.querySelector('h3')!.getBoundingClientRect();
        const hint = form.querySelector('p')!.getBoundingClientRect();
        const rect = (el: Element) => {
          const r = el.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, width: r.width };
        };
        return {
          form: rect(formBlock),
          direct: rect(direct),
          headingTop: heading.top,
          hintTop: hint.top,
          inDomOrder: !!(
            formBlock.compareDocumentPosition(direct) &
            Node.DOCUMENT_POSITION_FOLLOWING
          ),
        };
      });

    // The two columns come from the computed grid tracks, so the check follows
    // the CSS instead of copying its numbers: the form column is one and a half
    // times the Direct links column.
    const tracks = (page: Page) =>
      page.evaluate(() => {
        const block = document
          .querySelector('form[data-contact-form]')!
          .closest('[data-entrance-item]')!;
        return getComputedStyle(block.parentElement!)
          .gridTemplateColumns.split(' ')
          .map(parseFloat);
      });

    for (const width of [1280, 860]) {
      test(`the form and the Direct links sit in a 1.5 to 1 grid at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/${locale}`);
        await fontsReady(page);

        const [left, right] = await tracks(page);
        expect(Math.abs(left / right - 1.5)).toBeLessThanOrEqual(0.01);

        const b = await blocks(page);
        expect(Math.abs(b.form.width - left)).toBeLessThanOrEqual(1);
        expect(Math.abs(b.direct.width - right)).toBeLessThanOrEqual(1);
        expect(b.inDomOrder).toBe(true);
        // Side by side: the same top, the form block on the left.
        expect(Math.abs(b.form.top - b.direct.top)).toBeLessThanOrEqual(1);
        if (width === 1280) {
          expect(Math.abs(b.headingTop - b.hintTop)).toBeLessThanOrEqual(1);
        }
      });
    }

    for (const width of [390, 320]) {
      test(`the form block sits above the Direct links at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/${locale}`);
        await fontsReady(page);

        const b = await blocks(page);
        expect(b.inDomOrder).toBe(true);
        expect(b.form.top).toBeLessThan(b.direct.top);
        expect(b.direct.top).toBeGreaterThanOrEqual(b.form.bottom - 1);
      });
    }

    // Written as fixed numbers, never read from the page: 2 lines is 42px and 3
    // lines is 63px at the small type size.
    const noteLines = (width: number) =>
      width === 320 || (width === 390 && locale === 'es') ? 3 : 2;

    for (const width of [1280, 860, 390, 320]) {
      const lines = noteLines(width);
      test(`the privacy note is ${lines} lines at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/${locale}`);
        await fontsReady(page);

        const note = await page.locator('#contact-privacy').evaluate((el) => ({
          height: el.getBoundingClientRect().height,
          line: parseFloat(getComputedStyle(el).lineHeight),
          overflow: el.scrollWidth - el.clientWidth,
        }));
        expect(
          Math.abs(note.height - (lines === 2 ? 42 : 63)),
        ).toBeLessThanOrEqual(2);
        expect(Math.round(note.height / note.line)).toBe(lines);
        expect(note.overflow).toBeLessThanOrEqual(0);
      });
    }

    for (const width of [1280, 390]) {
      test(`the characters message is one line at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/${locale}`);
        await fontsReady(page);
        await waitForHydration(page);

        await fillContact(page, locale, {
          ...valid,
          email: 'ana\u0085@example.test',
        });
        await sendButton(page, locale).click();
        const message = page.locator('#contact-email-error');
        await expect(message).toHaveText(c.errors.email.characters);

        const size = await message.evaluate((el) => ({
          height: el.getBoundingClientRect().height,
          line: parseFloat(getComputedStyle(el).lineHeight),
        }));
        expect(Math.round(size.height / size.line)).toBe(1);
      });
    }

    const wideName = 'W'.repeat(100);

    for (const width of [320, 390, 860, 1280]) {
      test(`nothing scrolls sideways at ${width}px in the idle, error, failure and thank-you states`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/${locale}`);
        await fontsReady(page);
        await waitForHydration(page);

        const overflow = () =>
          page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          );
        expect(await overflow(), 'idle').toBeLessThanOrEqual(0);

        // Three errors at once, the longest copy the server can produce.
        await dropMaxLength(page);
        await fillContact(page, locale, {
          name: 'a'.repeat(101),
          email: 'x'.repeat(300),
          message: '',
        });
        await sendButton(page, locale).click();
        await expect(page.locator('#contact-message-error')).toBeVisible();
        expect(await overflow(), 'errors').toBeLessThanOrEqual(0);

        await fillContact(page, locale, {
          name: wideName,
          email: TEST_FAILURE_EMAIL,
          message: 'Hello',
        });
        await sendButton(page, locale).click();
        await expect(page.locator('#contact-failure')).toBeVisible();
        expect(await overflow(), 'failure').toBeLessThanOrEqual(0);

        await page.locator('#contact-email').fill(valid.email);
        await sendButton(page, locale).click();
        const title = page.locator('#contact-thanks');
        await expect(title).toBeVisible();
        expect(await overflow(), 'thank-you').toBeLessThanOrEqual(0);

        // A 100-character name wraps inside the heading's measure and never
        // runs past the form block.
        const edges = await page.evaluate(() => {
          const heading = document
            .getElementById('contact-thanks')!
            .getBoundingClientRect();
          const block = document
            .querySelector('form[data-contact-form]')!
            .closest('[data-entrance-item]')!
            .getBoundingClientRect();
          const style = getComputedStyle(
            document.getElementById('contact-thanks')!,
          );
          return {
            right: heading.right,
            blockRight: block.right,
            height: heading.height,
            line: parseFloat(style.lineHeight),
          };
        });
        expect(edges.right).toBeLessThanOrEqual(edges.blockRight + 0.5);
        expect(edges.height).toBeGreaterThan(edges.line * 1.5);
      });
    }

    test.describe('on the full-page path', () => {
      test.use({ javaScriptEnabled: false });

      for (const width of [320, 390, 860, 1280]) {
        test(`the failure and thank-you do not scroll sideways at ${width}px`, async ({
          page,
        }) => {
          await page.setViewportSize({ width, height: 800 });
          const overflow = () =>
            page.evaluate(
              () => document.documentElement.scrollWidth - window.innerWidth,
            );

          await page.goto(`/${locale}`);
          await fillContact(page, locale, {
            name: wideName,
            email: TEST_FAILURE_EMAIL,
            message: 'Hello',
          });
          await submitContact(page, locale);
          await expect(page.locator('#contact-failure')).toBeVisible();
          expect(await overflow(), 'failure').toBeLessThanOrEqual(0);

          await page.goto(`/${locale}`);
          await fillContact(page, locale, {
            name: wideName,
            email: valid.email,
            message: 'Hello',
          });
          await submitContact(page, locale);
          await expect(page.locator('#contact-thanks')).toBeVisible();
          expect(await overflow(), 'thank-you').toBeLessThanOrEqual(0);
        });
      }
    });

    // A full-page answer is a new document, opened at the top and carried down
    // to the focused result by the browser. With motion allowed that scroll is
    // smooth, so the position is read once it has stopped moving.
    test.describe('where a full-page answer lands', () => {
      test.use({ javaScriptEnabled: false });

      // Reads the scroll position every 50ms until it has held still for
      // 400ms somewhere below the top.
      const scrollSettled = async (page: Page) => {
        let last = -1;
        let held = 0;
        for (let i = 0; i < 100; i += 1) {
          const y = await page.evaluate(() => Math.round(window.scrollY));
          held = y === last ? held + 1 : 0;
          last = y;
          if (held >= 8 && y > 0) return y;
          await page.waitForTimeout(50);
        }
        throw new Error('the page never stopped scrolling below the top');
      };

      const focusedBox = (page: Page) =>
        page.evaluate(() => {
          const el = document.activeElement!;
          const r = el.getBoundingClientRect();
          return {
            id: el.id,
            top: r.top,
            bottom: r.bottom,
            height: window.innerHeight,
          };
        });

      const answers = {
        thanks: { email: valid.email, focus: 'contact-thanks' },
        failure: { email: TEST_FAILURE_EMAIL, focus: 'contact-failure' },
        invalid: { email: '', focus: 'contact-name' },
      } as const;

      for (const [width, height] of [
        [1280, 800],
        [390, 844],
      ] as const) {
        for (const motion of ['no-preference', 'reduce'] as const) {
          for (const [kind, answer] of Object.entries(answers)) {
            test(`the ${kind} answer ends in view at ${width}px with motion ${motion === 'reduce' ? 'reduced' : 'allowed'}`, async ({
              browser,
            }) => {
              const context = await browser.newContext({
                javaScriptEnabled: false,
                reducedMotion: motion,
                viewport: { width, height },
              });
              const page = await context.newPage();
              try {
                await page.goto(`/${locale}`);
                await fillContact(page, locale, {
                  name: kind === 'invalid' ? '' : valid.name,
                  email: answer.email,
                  message: valid.message,
                });
                await submitContact(page, locale);

                const y = await scrollSettled(page);
                expect(y).toBeGreaterThan(0);
                const box = await focusedBox(page);
                expect(box.id).toBe(answer.focus);
                expect(box.top).toBeGreaterThanOrEqual(0);
                expect(box.bottom).toBeLessThanOrEqual(box.height);
              } finally {
                await context.close();
              }
            });
          }
        }
      }
    });

    for (const width of [1280, 390]) {
      test(`every control is at least 44px high and the textarea holds its height at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/${locale}`);
        await fontsReady(page);
        await waitForHydration(page);

        const form = contactForm(page);
        const message = page.locator('#contact-message');
        // The textarea's own computed minimum, not a copied number.
        const minHeight = await message.evaluate((el) =>
          parseFloat(getComputedStyle(el).minHeight),
        );
        expect(minHeight).toBeGreaterThan(0);
        for (const control of [
          page.locator('#contact-name'),
          page.locator('#contact-email'),
          message,
          sendButton(page, locale),
        ]) {
          const box = (await control.boundingBox())!;
          expect(box.height).toBeGreaterThanOrEqual(44);
        }

        expect(
          Math.abs((await message.boundingBox())!.height - minHeight),
        ).toBeLessThanOrEqual(1);

        await dropMaxLength(page);
        await message.fill('line of text\n'.repeat(400).slice(0, 5000));
        await expect(message).toHaveValue(/line of text/);
        expect(
          Math.abs((await message.boundingBox())!.height - minHeight),
        ).toBeLessThanOrEqual(1);
        const scrolls = await message.evaluate((el) => ({
          scroll: el.scrollHeight,
          client: el.clientHeight,
        }));
        expect(scrolls.scroll).toBeGreaterThan(scrolls.client);
        await expect(form).toBeVisible();
      });
    }
  });
}

test.describe('contact build output', () => {
  test('keeps the home pages statically generated', () => {
    const manifest = JSON.parse(
      readFileSync(path.join(nextDir(), 'prerender-manifest.json'), 'utf8'),
    ) as {
      routes: Record<string, unknown>;
      dynamicRoutes: Record<string, unknown>;
    };
    expect(Object.keys(manifest.routes)).toEqual(
      expect.arrayContaining(['/en', '/es']),
    );
    expect(Object.keys(manifest.dynamicRoutes)).toContain('/[locale]');
  });

  test('serves no sender detail in the HTML or the client files', async ({
    page,
  }) => {
    const forbidden = [
      'api.resend.com',
      'onboarding@resend.dev',
      'RESEND_API_KEY',
      'CONTACT_TO_EMAIL',
      TEST_FAILURE_EMAIL,
    ];

    for (const locale of locales) {
      const response = await page.request.get(`/${locale}`);
      expect(response.ok()).toBe(true);
      const html = await response.text();
      for (const needle of forbidden) {
        expect(html, `/${locale} must not contain ${needle}`).not.toContain(
          needle,
        );
      }
    }

    const files = walk(path.join(nextDir(), 'static'));
    expect(files.length).toBeGreaterThan(0);
    const leaks: string[] = [];
    for (const file of files) {
      const body = readFileSync(file, 'latin1');
      for (const needle of forbidden) {
        if (body.includes(needle))
          leaks.push(`${path.basename(file)}: ${needle}`);
      }
    }
    expect(leaks).toEqual([]);
  });
});

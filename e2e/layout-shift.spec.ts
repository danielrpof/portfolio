import { expect, test, type Page } from '@playwright/test';
import pages from '../pages.json';
import { TEST_FAILURE_EMAIL } from '../src/lib/contact-senders';
import {
  contactForm,
  fillContact,
  messages,
  sendButton,
  submitContact,
  waitForHydration,
  type Locale,
} from './contact-helpers';

const LIMIT = 0.05;

// A layout shift within 500 ms of a press or a key counts as expected, so the
// held answer must arrive after that window to be counted as a real shift.
const PAST_RECENT_INPUT_MS = 700;

const viewports = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'phone', width: 390, height: 844 },
] as const;

declare global {
  interface Window {
    __layoutShift: number;
  }
}

// Sums every layout shift that did not follow a press or a key. `buffered`
// replays the shifts that happened before the observer started.
async function trackLayoutShift(page: Page) {
  await page.addInitScript(() => {
    window.__layoutShift = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & {
          value: number;
          hadRecentInput: boolean;
        };
        if (!shift.hadRecentInput) window.__layoutShift += shift.value;
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
}

// Walks the page top to bottom in steps of 80% of the viewport, so lazy media
// and entrances load the way they do for a reader.
async function scrollToBottom(page: Page) {
  const step = await page.evaluate(() => Math.round(window.innerHeight * 0.8));
  for (;;) {
    const atBottom = await page.evaluate((by) => {
      window.scrollBy(0, by);
      return (
        window.scrollY + window.innerHeight >=
        document.documentElement.scrollHeight - 1
      );
    }, step);
    await page.waitForTimeout(150);
    if (atBottom) return;
  }
}

for (const url of pages) {
  for (const viewport of viewports) {
    test.describe(`${url} at ${viewport.name} (${viewport.width}px)`, () => {
      test.use({
        viewport: { width: viewport.width, height: viewport.height },
      });

      test(`scrolled layout shift stays below ${LIMIT}`, async ({ page }) => {
        await trackLayoutShift(page);
        await page.goto(url);
        await scrollToBottom(page);
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(300);

        const shift = await page.evaluate(() => window.__layoutShift);
        test.info().annotations.push({
          type: 'layout shift',
          description: `${url} ${viewport.name}: ${shift.toFixed(4)}`,
        });
        expect(shift).toBeLessThan(LIMIT);
      });

      test('every video and image in main reserves its box', async ({
        page,
      }) => {
        await page.goto(url);

        const { total, unreserved } = await page.evaluate(() => {
          const numeric = (value: string | null) =>
            value !== null && /^\d+(\.\d+)?$/.test(value) && Number(value) > 0;
          const media = [...document.querySelectorAll('main video, main img')];
          return {
            total: media.length,
            unreserved: media
              .filter((el) => {
                const sized =
                  numeric(el.getAttribute('width')) &&
                  numeric(el.getAttribute('height'));
                const ratio = getComputedStyle(el).aspectRatio;
                return !sized && (ratio === 'auto' || ratio === '');
              })
              .map((el) => el.outerHTML.slice(0, 120)),
          };
        });

        // The home pages show the demo video and screenshots, so the scan
        // must find media there or it checks nothing.
        if (/^\/(en|es)$/.test(url)) expect(total).toBeGreaterThan(0);
        expect(unreserved).toEqual([]);
      });
    });
  }
}

// The contact section changes state without moving anything around it: the
// stage (the form's parent) and the whole page keep their height through every
// state change. The shift sum counts only what did not follow a press or a
// key, so the held send and its late answer are what it is really measuring.
const stageHeight = (page: Page) =>
  contactForm(page).evaluate((form) => form.parentElement!.offsetHeight);

const pageHeight = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollHeight);

const settled = (page: Page) =>
  page.evaluate(() =>
    document.fonts.ready
      .then(() =>
        Promise.all(
          document
            .getAnimations()
            .map((animation) => animation.finished.catch(() => undefined)),
        ),
      )
      .then(() => true),
  );

// Two animation frames and then one task: pending layout-shift entries are
// delivered by then, so the sum read next includes them.
const afterFrames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => setTimeout(resolve, 0)),
        ),
      ),
  );

const scrollToContact = (page: Page) =>
  page.evaluate(() =>
    document
      .getElementById('contact')!
      .scrollIntoView({ behavior: 'instant', block: 'start' }),
  );

const contactValid = {
  name: 'Ana',
  email: 'ana@example.test',
  message: 'Hello',
};

for (const locale of ['en', 'es'] as const satisfies readonly Locale[]) {
  const c = messages[locale].Contact;

  for (const viewport of viewports) {
    test.describe(`/${locale} contact state changes at ${viewport.name} (${viewport.width}px)`, () => {
      test.use({
        viewport: { width: viewport.width, height: viewport.height },
      });

      test('the stage and the page keep their height through every state', async ({
        page,
      }) => {
        await trackLayoutShift(page);
        await page.goto(`/${locale}`);
        await waitForHydration(page);
        await scrollToContact(page);
        await settled(page);

        const stage = await stageHeight(page);
        const total = await pageHeight(page);
        const unchanged = async (step: string) => {
          expect(
            Math.abs((await stageHeight(page)) - stage),
            `${step}: stage`,
          ).toBeLessThanOrEqual(1);
          expect(
            Math.abs((await pageHeight(page)) - total),
            `${step}: page`,
          ).toBeLessThanOrEqual(1);
        };

        // An empty send: three errors.
        await sendButton(page, locale).click();
        await expect(page.locator('#contact-message-error')).toBeVisible();
        await unchanged('errors');

        // One field corrected: its error leaves.
        await page.locator('#contact-name').fill(contactValid.name);
        await expect(page.locator('#contact-name-error')).toHaveCount(0);
        await unchanged('a corrected field');

        // A send held at the server: Sending.
        await fillContact(page, locale, {
          ...contactValid,
          email: TEST_FAILURE_EMAIL,
        });
        let release!: () => void;
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        await page.route(`**/${locale}`, async (route) => {
          if (route.request().method() !== 'POST') return route.continue();
          await gate;
          return route.continue();
        });
        await sendButton(page, locale).click();
        await expect(
          contactForm(page).getByRole('button', { name: c.sending }),
        ).toBeDisabled();
        await unchanged('sending');

        // The answer arrives well after the press: the failure.
        await page.waitForTimeout(PAST_RECENT_INPUT_MS);
        release();
        await expect(page.locator('#contact-failure')).toBeVisible();
        await unchanged('failure');
        await page.unroute(`**/${locale}`);

        // The call itself is rejected: the reload line takes the notice slot.
        await page.route(`**/${locale}`, (route) =>
          route.request().method() === 'POST'
            ? route.abort()
            : route.continue(),
        );
        await sendButton(page, locale).click();
        await expect(page.locator('#contact-rejected')).toBeVisible();
        await settled(page);
        await unchanged('rejected');
        await page.unroute(`**/${locale}`);

        // A valid send: the thank-you replaces the form in place.
        await page.locator('#contact-email').fill(contactValid.email);
        await sendButton(page, locale).click();
        await expect(page.locator('#contact-thanks')).toBeVisible();
        await settled(page);
        await unchanged('thank-you');

        // And back to a fresh form.
        await page.getByRole('link', { name: c.thanks.another }).click();
        await expect(page.locator('#contact-name')).toBeFocused();
        await settled(page);
        await unchanged('send another');

        await afterFrames(page);
        const shift = await page.evaluate(() => window.__layoutShift);
        test.info().annotations.push({
          type: 'layout shift',
          description: `/${locale} contact states ${viewport.name}: ${shift.toFixed(4)}`,
        });
        expect(shift).toBeLessThan(LIMIT);
      });
    });
  }

  test.describe(`/${locale} contact notice cell`, () => {
    // The three notice strings share one grid cell, so the cell is exactly as
    // tall as the tallest of them. Each is measured on its own by letting it
    // keep its natural height instead of stretching to the cell.
    for (const width of [320, 390, 860, 1280]) {
      test(`the cell is as tall as its tallest string at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/${locale}`);
        await settled(page);

        const sizes = await page
          .locator('#contact-failure')
          .evaluate((failure) => {
            const cell = failure.parentElement!;
            const strings = [...cell.children] as HTMLElement[];
            for (const string of strings) string.style.alignSelf = 'start';
            return {
              count: strings.length,
              cell: cell.getBoundingClientRect().height,
              heights: strings.map((s) => s.getBoundingClientRect().height),
            };
          });

        expect(sizes.count).toBe(3);
        expect(
          Math.abs(sizes.cell - Math.max(...sizes.heights)),
        ).toBeLessThanOrEqual(1);
      });
    }
  });

  test.describe(`/${locale} contact result without JavaScript`, () => {
    test.use({
      javaScriptEnabled: false,
      viewport: { width: 1280, height: 800 },
    });

    for (const width of [1280, 390]) {
      test(`a full-page result has the idle stage height at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/${locale}`);
        await page.evaluate(() => document.fonts.ready);
        const idle = await stageHeight(page);

        await fillContact(page, locale, contactValid);
        await submitContact(page, locale);
        await expect(page.locator('#contact-thanks')).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        expect(
          Math.abs((await stageHeight(page)) - idle),
          'thank-you',
        ).toBeLessThanOrEqual(1);

        await page.goto(`/${locale}`);
        await fillContact(page, locale, {
          ...contactValid,
          email: TEST_FAILURE_EMAIL,
        });
        await submitContact(page, locale);
        await expect(page.locator('#contact-failure')).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        expect(
          Math.abs((await stageHeight(page)) - idle),
          'failure',
        ).toBeLessThanOrEqual(1);
      });
    }
  });

  test.describe(`/${locale} contact errors at 320px`, () => {
    test.use({ viewport: { width: 320, height: 568 } });

    // The one change that does move the page: at this width an error line can
    // wrap. It follows the visitor's own press and the change is recorded, not
    // hidden.
    test('records the page height change when three errors wrap', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await waitForHydration(page);
      await scrollToContact(page);
      await settled(page);

      const before = await pageHeight(page);
      await fillContact(page, locale, {
        name: 'a'.repeat(100),
        email: 'x',
        message: '',
      });
      await sendButton(page, locale).click();
      await expect(page.locator('#contact-message-error')).toBeVisible();
      const after = await pageHeight(page);

      test.info().annotations.push({
        type: 'page height change at 320px',
        description: `/${locale}: ${after - before}px (${before} to ${after})`,
      });
      expect(after).toBeGreaterThanOrEqual(before);
    });
  });
}

// Proves the observer reports real shifts: pushing the visible page down must
// register, or a sum of zero above would mean nothing.
test('the sum sees a shift that is forced', async ({ page }) => {
  await trackLayoutShift(page);
  await page.goto('/en');
  await page.waitForLoadState('networkidle');
  // Shifts of content that is still entering are not counted, so let the
  // opening sequence finish first.
  await page.waitForTimeout(2000);

  await page.evaluate(() => {
    const spacer = document.createElement('div');
    spacer.style.height = '300px';
    document.body.prepend(spacer);
  });

  await expect
    .poll(() => page.evaluate(() => window.__layoutShift), { timeout: 5000 })
    .toBeGreaterThan(LIMIT);
});

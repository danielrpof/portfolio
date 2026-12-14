import { createRequire } from 'node:module';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import pages from '../pages.json';
import { TEST_FAILURE_EMAIL } from '../src/lib/contact-senders';
import {
  contactForm,
  dropMaxLength,
  fillContact,
  sendButton,
  waitForHydration,
  type Locale,
} from './contact-helpers';
import { needleDropAtDcl, settleNeedleDrop } from './needle-drop-helpers';

// Axe must audit WCAG A and AA, including the 2.2 AA rules. The non-vacuity
// tests below prove this list really selects rules and catches violations.
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

// Every page the site serves. The home pages carry the hero and the Now
// viewing bar; the other pages have neither.
const homePages = pages.filter((page) => /^\/(en|es)$/.test(page));

const audit = (page: Page) => new AxeBuilder({ page }).withTags(TAGS).analyze();

const fontsReady = (page: Page) =>
  page.evaluate(() => document.fonts.ready.then(() => true));

type AxeResults = Awaited<ReturnType<typeof audit>>;

// Rule ids and targets, so a failure names what to fix.
const describeViolations = (results: AxeResults) =>
  results.violations.map((violation) => ({
    id: violation.id,
    targets: violation.nodes.map((node) => node.target.join(' ')),
  }));

test.describe('reduced motion: all entrance content is present', () => {
  test.use({ reducedMotion: 'reduce' });

  for (const url of pages) {
    test(`axe finds no violations on ${url}`, async ({ page }) => {
      await page.goto(url);
      await fontsReady(page);

      const results = await audit(page);

      expect(describeViolations(results)).toEqual([]);
      expect(results.passes.length).toBeGreaterThan(0);
    });
  }
});

// The Now viewing bar only exists after the Hero scrolls away, and its list is
// closed until pressed. Lighthouse never scrolls, so this is the only audit of
// those states.
const viewports = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'phone', width: 390, height: 844 },
] as const;

// Scrolls so the top of the first section sits just above the 45% line.
const scrollFirstSectionPastLine = (page: Page) =>
  page.evaluate(() => {
    const first = document.querySelector('section[data-entrance]')!;
    const top = first.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({
      top: top - window.innerHeight * 0.45 + 2,
      behavior: 'instant',
    });
  });

// Axe reads computed colours, so let every running transition and entrance
// finish before it looks. An animation cancelled on the way (its trigger went
// away) rejects `finished`; its element is then at rest, which is what the
// audit needs, so a cancel counts as settled.
const animationsSettled = (page: Page) =>
  page.evaluate(() =>
    Promise.all(
      document.getAnimations().map((a) => a.finished.catch(() => undefined)),
    ).then(() => true),
  );

test.describe('motion allowed, after the needle drop settles', () => {
  test.use({ reducedMotion: 'no-preference' });

  for (const url of pages) {
    test(`axe finds no violations on ${url}`, async ({ page }) => {
      if (homePages.includes(url)) {
        // The probe proves the drop really played, so the audit is of the hero
        // it left behind, not of a hero that was at rest all along.
        const readAtDcl = await needleDropAtDcl(page);
        await page.goto(url);
        expect(await readAtDcl()).toBe(true);
        await fontsReady(page);
        await settleNeedleDrop(page);
      } else {
        // No hero on this page, so there is no drop to wait for.
        await page.goto(url);
        await fontsReady(page);
      }
      await animationsSettled(page);

      const results = await audit(page);

      expect(describeViolations(results)).toEqual([]);
      expect(results.passes.length).toBeGreaterThan(0);
    });
  }
});

for (const viewport of viewports) {
  for (const url of homePages) {
    test.describe(`bar open on ${url} at ${viewport.name}`, () => {
      test.use({
        viewport: { width: viewport.width, height: viewport.height },
      });

      test('axe finds no violations with the section list open', async ({
        page,
      }) => {
        await page.goto(url);
        await fontsReady(page);
        // The hero's needle drop plays on this fresh page; let it end first.
        await settleNeedleDrop(page);
        await scrollFirstSectionPastLine(page);

        const control = page.locator('[data-nowbar] button');
        await expect(control).toBeVisible();
        await control.click();
        await expect(control).toHaveAttribute('aria-expanded', 'true');
        await expect(page.locator('[data-nowbar] ol')).toHaveCSS(
          'visibility',
          'visible',
        );
        await animationsSettled(page);

        const results = await audit(page);

        expect(describeViolations(results)).toEqual([]);
        expect(results.passes.length).toBeGreaterThan(0);
      });
    });
  }
}

// The contact section in each state it can be in. Every state is set up on the
// JavaScript path, so the audit sees the section as a visitor sees it after
// pressing Send. The idle section is already part of the page audits above.
const contactValid = {
  name: 'Ana',
  email: 'ana@example.test',
  message: 'Hello',
};

// Scrolls the Contact section onto the 45% line, where the Now viewing bar is
// shown for it.
const scrollContactToLine = (page: Page) =>
  page.evaluate(() => {
    const top =
      document.getElementById('contact')!.getBoundingClientRect().top +
      window.scrollY;
    window.scrollTo({
      top: top - window.innerHeight * 0.45 + 2,
      behavior: 'instant',
    });
  });

async function openContact(page: Page, url: string, motionAllowed: boolean) {
  await page.goto(url);
  await fontsReady(page);
  // With motion allowed the hero's needle drop plays on this fresh page.
  if (motionAllowed) await settleNeedleDrop(page);
  await waitForHydration(page);
  await scrollContactToLine(page);
  await expect(page.locator('[data-nowbar] button')).toBeVisible();
  await animationsSettled(page);
}

async function expectNoViolations(page: Page) {
  await animationsSettled(page);
  const results = await audit(page);
  expect(describeViolations(results)).toEqual([]);
  expect(results.passes.length).toBeGreaterThan(0);
}

for (const motionAllowed of [false, true]) {
  test.describe(`contact states, ${motionAllowed ? 'motion allowed' : 'reduced motion'}`, () => {
    test.use({
      reducedMotion: motionAllowed ? 'no-preference' : 'reduce',
      viewport: { width: 1280, height: 800 },
    });

    for (const url of homePages) {
      const locale = url.slice(1) as Locale;

      test.describe(url, () => {
        test('three different error codes shown at once', async ({ page }) => {
          await openContact(page, url, motionAllowed);
          await dropMaxLength(page);
          await fillContact(page, locale, {
            name: 'a'.repeat(101),
            email: 'not-an-email',
            message: '',
          });
          await sendButton(page, locale).click();
          await expect(page.locator('#contact-name-error')).toBeVisible();
          await expect(page.locator('#contact-email-error')).toBeVisible();
          await expect(page.locator('#contact-message-error')).toBeVisible();

          await expectNoViolations(page);
        });

        test('sending', async ({ page }) => {
          await openContact(page, url, motionAllowed);
          await fillContact(page, locale, contactValid);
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
            contactForm(page).getByRole('button', { disabled: true }),
          ).toBeVisible();

          try {
            await expectNoViolations(page);
          } finally {
            release();
          }
        });

        test('thanked', async ({ page }) => {
          await openContact(page, url, motionAllowed);
          await fillContact(page, locale, contactValid);
          await sendButton(page, locale).click();
          await expect(page.locator('#contact-thanks')).toBeFocused();

          await expectNoViolations(page);
        });

        test('failed', async ({ page }) => {
          await openContact(page, url, motionAllowed);
          await fillContact(page, locale, {
            ...contactValid,
            email: TEST_FAILURE_EMAIL,
          });
          await sendButton(page, locale).click();
          await expect(page.locator('#contact-failure')).toBeFocused();

          await expectNoViolations(page);
        });

        test('rejected', async ({ page }) => {
          await openContact(page, url, motionAllowed);
          await page.route(`**/${locale}`, (route) =>
            route.request().method() === 'POST'
              ? route.abort()
              : route.continue(),
          );
          await fillContact(page, locale, contactValid);
          await sendButton(page, locale).click();
          await expect(page.locator('#contact-rejected')).toBeFocused();

          await expectNoViolations(page);
        });

        test('a field focused, with the bar shown and then hidden', async ({
          page,
        }) => {
          await openContact(page, url, motionAllowed);
          await expect(page.locator('[data-nowbar] > div')).toHaveCSS(
            'opacity',
            '1',
          );
          await expectNoViolations(page);

          await page.locator('#contact-name').focus();
          await expect(page.locator('[data-nowbar] > div')).toHaveCSS(
            'opacity',
            '0',
          );
          await expectNoViolations(page);
        });
      });
    }
  });
}

test.describe('the audit cannot pass vacuously', () => {
  test('a broken fixture is flagged for image-alt and color-contrast', async ({
    page,
  }) => {
    await page.setContent(
      `<!doctype html>
<html lang="en">
  <head><title>Broken fixture</title></head>
  <body>
    <main>
      <img src="x.png">
      <p style="color: #777777; background: #808080">Grey text on a grey background.</p>
    </main>
  </body>
</html>`,
    );

    const results = await audit(page);
    const ids = results.violations.map((violation) => violation.id);

    expect(ids).toContain('image-alt');
    expect(ids).toContain('color-contrast');
  });

  test('the wcag22aa tag selects at least one rule', async ({ page }) => {
    // axe-core is a dependency of @axe-core/playwright, not of this project,
    // so resolve it from where that package resolves it.
    const fromAxePlaywright = createRequire(
      require.resolve('@axe-core/playwright'),
    );
    await page.setContent(
      '<!doctype html><html lang="en"><body></body></html>',
    );
    await page.addScriptTag({ path: fromAxePlaywright.resolve('axe-core') });

    const count = await page.evaluate(
      () =>
        (
          window as unknown as {
            axe: { getRules: (tags: string[]) => unknown[] };
          }
        ).axe.getRules(['wcag22aa']).length,
    );

    expect(count).toBeGreaterThan(0);
  });
});

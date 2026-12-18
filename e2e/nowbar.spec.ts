import { expect, test, type Locator, type Page } from '@playwright/test';
import en from '../src/messages/en.json';
import es from '../src/messages/es.json';
import { sections } from '../src/lib/sections';

const messages = { en, es };
const locales = ['en', 'es'] as const;
type Locale = (typeof locales)[number];

const total = sections.length;
const IDENTITY = /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/;

const title = (locale: Locale, index: number) =>
  messages[locale].Sections[sections[index].key].title;

// "Now viewing: Skills, 4 of 6" / "Ahora viendo: Habilidades, 4 de 6", built
// from the messages the same way the component builds it.
function expectedName(locale: Locale, index: number) {
  const m = messages[locale].NowViewing;
  const position = m.position
    .replace('{current}', String(index + 1))
    .replace('{total}', String(total));
  return `${m.prefix}${m.afterPrefix}${title(locale, index)}${m.afterName}${position}`;
}

const bar = (page: Page) => page.locator('[data-nowbar] > div');
const button = (page: Page, locale: Locale) =>
  page.getByRole('button', {
    name: new RegExp(`^${messages[locale].NowViewing.prefix}`),
  });
const rows = (page: Page) => page.locator('[data-nowbar] ol a');
const list = (page: Page) => page.locator('[data-nowbar] ol');

const scrollTo = (page: Page, top: number) =>
  page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), top);

// Scrolls so the top of a section sits just above the 45% line.
const putOnLine = (page: Page, id: string) =>
  page.evaluate((target) => {
    const el = document.getElementById(target)!;
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({
      top: top - window.innerHeight * 0.45 + 2,
      behavior: 'instant',
    });
  }, id);

const scrollToBottom = (page: Page) =>
  page.evaluate(() =>
    window.scrollTo({
      top: document.documentElement.scrollHeight,
      behavior: 'instant',
    }),
  );

const activeId = (page: Page) =>
  page.evaluate(() => document.activeElement?.id ?? '');

// Two animation frames: one for the scroll handler, one for React's commit.
const settle = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );

const scaleX = async (locator: Locator) =>
  locator.evaluate((el) => {
    const t = getComputedStyle(el).transform;
    return t === 'none' ? 1 : Number(t.slice(7, -1).split(', ')[0]);
  });

const finishAnimations = (target: Locator) =>
  target.evaluate((el) =>
    Promise.all(el.getAnimations().map((a) => a.finished)),
  );

// Brings the Contact section onto the 45% line so the bar is shown, lets its
// slide-in finish, then puts focus in the Name field.
async function focusContactField(page: Page, locale: Locale = 'en') {
  await putOnLine(page, 'contact');
  await expect(button(page, locale)).toBeVisible();
  await finishAnimations(bar(page));
  await page.locator('#contact-name').focus();
}

// Moves focus to the Contact heading, which sits outside the form.
const focusContactHeading = (page: Page) =>
  page.locator('#contact-title').focus();

for (const locale of locales) {
  const m = messages[locale];

  test.describe(`/${locale} Now viewing bar`, () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test('is a later sibling of the shell, after the footer', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await expect(page.locator('.shell [data-nowbar]')).toHaveCount(0);
      await expect(page.locator('.shell ~ [data-nowbar]')).toHaveCount(1);
    });

    test('is hidden over the Hero, then names the current section', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await expect(button(page, locale)).toHaveCount(0);
      await expect(bar(page)).toHaveCSS('visibility', 'hidden');

      await putOnLine(page, sections[0].id);
      const control = button(page, locale);
      await expect(control).toBeVisible();
      await expect(control).toHaveAccessibleName(expectedName(locale, 0));
      expect(await control.getAttribute('aria-label')).toBeNull();

      await putOnLine(page, sections[3].id);
      await expect(control).toHaveAccessibleName(expectedName(locale, 3));
      expect(await control.getAttribute('aria-live')).toBeNull();

      await scrollToBottom(page);
      await expect(control).toHaveAccessibleName(
        expectedName(locale, total - 1),
      );

      await scrollTo(page, 0);
      await expect(button(page, locale)).toHaveCount(0);
      await expect(bar(page)).toHaveCSS('visibility', 'hidden');
    });

    test('opens the list with six rows and focuses the current one', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await putOnLine(page, sections[3].id);
      const control = button(page, locale);
      await expect(control).toBeVisible();
      await expect(control).toHaveAttribute('aria-expanded', 'false');

      await control.click();

      await expect(control).toHaveAttribute('aria-expanded', 'true');
      await expect(rows(page)).toHaveCount(total);
      await expect(page.locator('[data-nowbar] [aria-current]')).toHaveCount(1);
      const current = rows(page).nth(3);
      await expect(current).toHaveAttribute('aria-current', 'location');
      await expect(current).toBeFocused();
      await expect(
        page.getByRole('list', { name: m.NowViewing.listLabel }),
      ).toBeVisible();
    });

    test('Esc closes the list and returns focus to the button', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await putOnLine(page, sections[3].id);
      const control = button(page, locale);
      await control.click();
      await expect(rows(page).nth(3)).toBeFocused();

      await page.keyboard.press('Escape');

      await expect(control).toHaveAttribute('aria-expanded', 'false');
      await expect(control).toBeFocused();
    });

    test('a press outside closes the list and returns focus to the button', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await putOnLine(page, sections[3].id);
      const control = button(page, locale);
      await control.click();
      await expect(control).toHaveAttribute('aria-expanded', 'true');

      // The intro text is outside the bar and list and takes no focus.
      await page.locator(`#${sections[3].id} [data-entrance-intro]`).click();

      await expect(control).toHaveAttribute('aria-expanded', 'false');
      await expect(control).toBeFocused();
    });

    test('a press on a focusable heading outside closes the list and leaves focus on it', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await putOnLine(page, sections[3].id);
      const control = button(page, locale);
      await control.click();
      await expect(control).toHaveAttribute('aria-expanded', 'true');

      await page.locator(`#${sections[3].id} h2`).click();

      await expect(control).toHaveAttribute('aria-expanded', 'false');
      await expect.poll(() => activeId(page)).toBe(`${sections[3].id}-title`);
    });

    test('picking a row scrolls there, closes the list and focuses the heading', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await putOnLine(page, sections[3].id);
      const control = button(page, locale);
      await control.click();

      await rows(page).nth(1).click();

      await expect(page).toHaveURL(new RegExp(`#${sections[1].id}$`));
      await expect(control).toHaveAttribute('aria-expanded', 'false');
      await expect.poll(() => activeId(page)).toBe(`${sections[1].id}-title`);
    });

    test('the bottom of the page marks the last row current', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await scrollToBottom(page);
      await button(page, locale).click();
      await expect(rows(page)).toHaveCount(total);
      await expect(page.locator('[data-nowbar] [aria-current]')).toHaveCount(1);
      await expect(rows(page).nth(total - 1)).toHaveAttribute(
        'aria-current',
        'location',
      );
    });

    test('the fill tracks the scroll position with a transform', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await putOnLine(page, sections[0].id);
      await expect(button(page, locale)).toBeVisible();
      await page.evaluate(() =>
        window.scrollTo({
          top: (document.documentElement.scrollHeight - window.innerHeight) / 2,
          behavior: 'instant',
        }),
      );
      await settle(page);
      const fill = page.locator('[data-nowbar] [class*="fill"]');
      expect(Math.abs((await scaleX(fill)) - 0.5)).toBeLessThan(0.03);
    });

    test('the bar blurs its backdrop and the page reserves scroll padding on desktop', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await putOnLine(page, sections[0].id);
      const control = button(page, locale);
      await expect(control).toBeVisible();
      await expect(bar(page)).toHaveCSS('backdrop-filter', /blur\(12px\)/);
      await expect(page.locator('html')).not.toHaveCSS(
        'scroll-padding-bottom',
        '0px',
      );
    });

    test('is gone from the case study after a soft navigation, and back on the way home', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await expect(page.locator('html')).toHaveAttribute(
        'data-motion-ready',
        '',
      );
      await putOnLine(page, sections[0].id);
      await expect(button(page, locale)).toBeVisible();

      await page
        .locator('#drop-tracker')
        .getByRole('link', { name: m.DropTracker.caseStudy })
        .click();
      await page.waitForURL(
        (url) => url.pathname === `/${locale}/projects/drop-tracker`,
      );
      await expect(
        page.getByRole('heading', { level: 1, name: m.CaseStudy.title }),
      ).toBeVisible();
      await expect(page.locator('[data-nowbar]')).toHaveCount(0);

      await page.goBack();
      await page.waitForURL((url) => url.pathname === `/${locale}`);
      await expect(page.locator('[data-hero]')).toBeVisible();
      await putOnLine(page, sections[0].id);
      await expect(button(page, locale)).toBeVisible();
    });
  });

  test.describe(`/${locale} Now viewing bar on a phone`, () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('is opaque with no blur', async ({ page }) => {
      await page.goto(`/${locale}`);
      await putOnLine(page, sections[0].id);
      await expect(button(page, locale)).toBeVisible();
      await expect(bar(page)).toHaveCSS('backdrop-filter', 'none');
      await expect(bar(page)).toHaveCSS('background-color', 'rgb(68, 22, 31)');
    });

    test('sits in the thumb zone with the prefix visually hidden but in the name', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await putOnLine(page, sections[0].id);
      const control = button(page, locale);
      await expect(control).toBeVisible();
      await expect(control).toHaveAccessibleName(expectedName(locale, 0));

      // Measure after the slide-in has finished.
      await bar(page).evaluate((el) =>
        Promise.all(el.getAnimations().map((a) => a.finished)),
      );
      const box = (await bar(page).boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(844 * 0.8);
      expect(box.y + box.height).toBeLessThanOrEqual(844);

      const prefix = page.locator('[data-nowbar] [class*="prefix"]');
      const prefixBox = (await prefix.boundingBox())!;
      expect(prefixBox.width).toBeLessThanOrEqual(1);
    });

    test('the longest section names fit the name column without an ellipsis', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      for (const index of [2, 3, 4]) {
        await putOnLine(page, sections[index].id);
        await expect(button(page, locale)).toHaveAccessibleName(
          expectedName(locale, index),
        );
        const name = page.locator('[data-nowbar] button [class*="name"]');
        const fits = await name.evaluate((el) => ({
          scroll: el.scrollWidth,
          client: el.clientWidth,
          overflow: getComputedStyle(el).textOverflow,
        }));
        expect(fits.scroll).toBeLessThanOrEqual(fits.client);
        expect(fits.overflow).not.toBe('ellipsis');
      }
    });

    test('the last footer line stays clear of the bar at the bottom', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await scrollToBottom(page);
      await expect(button(page, locale)).toBeVisible();
      await settle(page);

      const gap = await page.evaluate(() => {
        const footer = document.querySelector('footer')!;
        const walker = document.createTreeWalker(footer, NodeFilter.SHOW_TEXT);
        let last: Node | null = null;
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (node.textContent?.trim()) last = node;
        }
        const range = document.createRange();
        range.selectNodeContents(last!);
        const text = range.getBoundingClientRect();
        const barBox = document
          .querySelector('[data-nowbar] > div')!
          .getBoundingClientRect();
        return barBox.top - text.bottom;
      });
      expect(gap).toBeGreaterThanOrEqual(0);
    });
  });

  test.describe(`/${locale} section list on a short landscape phone`, () => {
    test.use({ viewport: { width: 844, height: 390 } });

    test('every row is reachable and at least 48px tall', async ({ page }) => {
      await page.goto(`/${locale}`);
      await putOnLine(page, sections[2].id);
      const control = button(page, locale);
      await expect(control).toBeVisible();
      await control.click();
      await expect(rows(page)).toHaveCount(total);

      const last = rows(page).nth(total - 1);
      await last.scrollIntoViewIfNeeded();
      const box = (await last.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(390);

      const overflow = await list(page).evaluate((el) => ({
        scrolls: el.scrollHeight > el.clientHeight,
        y: getComputedStyle(el).overflowY,
      }));
      expect(overflow.y).toBe('auto');
      expect(overflow.scrolls).toBe(true);

      for (const row of await rows(page).all()) {
        const rowBox = (await row.boundingBox())!;
        expect(rowBox.height).toBeGreaterThanOrEqual(48);
      }
    });
  });

  test.describe(`/${locale} with JavaScript disabled`, () => {
    test.use({
      javaScriptEnabled: false,
      viewport: { width: 1280, height: 800 },
    });

    test('the bar stays hidden and the Tracklist still navigates', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await expect(bar(page)).toHaveCSS('visibility', 'hidden');

      await page
        .getByRole('navigation', { name: m.Tracklist.label })
        .getByRole('link')
        .first()
        .click();
      await expect(page).toHaveURL(new RegExp(`#${sections[0].id}$`));
      await expect(bar(page)).toHaveCSS('visibility', 'hidden');
    });
  });
}

test.describe('motion allowed', () => {
  test.use({
    reducedMotion: 'no-preference',
    viewport: { width: 1280, height: 800 },
  });

  test('the bar slides in with a transform and opacity animation and ends at rest', async ({
    page,
  }) => {
    await page.goto('/en');
    // Listen for the transitions before anything starts them. The opacity one
    // is short, so sampling the running animations afterwards can miss it
    // under load.
    await expect(page.locator('html')).toHaveAttribute('data-motion-ready', '');
    await bar(page).evaluate((el) => {
      const started: string[] = [];
      (window as unknown as { __barStarted: string[] }).__barStarted = started;
      el.addEventListener('transitionrun', (event) =>
        started.push((event as TransitionEvent).propertyName),
      );
    });
    await putOnLine(page, sections[0].id);
    await expect(button(page, 'en')).toBeVisible();

    await bar(page).evaluate((el) =>
      Promise.all(el.getAnimations().map((a) => a.finished)),
    );
    const started = await page.evaluate(() =>
      (window as unknown as { __barStarted: string[] }).__barStarted.sort(),
    );
    expect(started).toEqual(['opacity', 'transform']);
    await expect(bar(page)).toHaveCSS('transform', IDENTITY);
    await expect(bar(page)).toHaveCSS('opacity', '1');
  });

  test('focusing a contact field slides the bar out and blurring brings it back', async ({
    page,
  }) => {
    await page.goto('/en');
    await focusContactField(page);

    const running = await bar(page).evaluate((el) =>
      el
        .getAnimations()
        .map((a) => (a as CSSTransition).transitionProperty)
        .sort(),
    );
    expect(running).toEqual(['opacity', 'transform']);

    await finishAnimations(bar(page));
    await expect(bar(page)).toHaveCSS('opacity', '0');
    await expect(bar(page)).toHaveCSS('pointer-events', 'none');

    await focusContactHeading(page);
    await finishAnimations(bar(page));
    await expect(bar(page)).toHaveCSS('opacity', '1');
    await expect(bar(page)).toHaveCSS('transform', IDENTITY);
    await expect(bar(page)).toHaveCSS('pointer-events', 'auto');
  });

  test('changing section swaps the label once while the bar is shown', async ({
    page,
  }) => {
    await page.goto('/en');
    const name = page.locator('[data-nowbar] button [class*="name"]');
    await putOnLine(page, sections[0].id);
    await expect(button(page, 'en')).toBeVisible();
    expect(await name.getAttribute('data-swap')).toBeNull();

    await putOnLine(page, sections[1].id);
    await expect(name).toHaveAttribute('data-swap', 'true');
    await expect(name).toHaveText(title('en', 1));
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } });

  test('the bar appears in the same frame with no animation, and only the fill keeps moving', async ({
    page,
  }) => {
    await page.goto('/en');
    const control = button(page, 'en');
    await expect(control).toHaveCount(0);

    await putOnLine(page, sections[0].id);
    await settle(page);

    const state = await bar(page).evaluate((el) => ({
      visibility: getComputedStyle(el).visibility,
      transform: getComputedStyle(el).transform,
      animations: el.getAnimations().length,
    }));
    expect(state.visibility).toBe('visible');
    expect(state.transform).toMatch(IDENTITY);
    expect(state.animations).toBe(0);
    await expect(control).toBeVisible();

    const name = page.locator('[data-nowbar] button [class*="name"]');
    await putOnLine(page, sections[1].id);
    await settle(page);
    await expect(control).toHaveAccessibleName(expectedName('en', 1));
    expect(await name.evaluate((el) => el.getAnimations().length)).toBe(0);

    const fill = page.locator('[data-nowbar] [class*="fill"]');
    const before = await scaleX(fill);
    await putOnLine(page, sections[4].id);
    await settle(page);
    expect(await scaleX(fill)).toBeGreaterThan(before);

    await scrollTo(page, 0);
    await settle(page);
    await expect(bar(page)).toHaveCSS('visibility', 'hidden');
  });

  test('focusing a contact field hides the bar with no animation', async ({
    page,
  }) => {
    await page.goto('/en');
    await focusContactField(page);
    await settle(page);

    await expect(bar(page)).toHaveCSS('opacity', '0');
    await expect(bar(page)).toHaveCSS('pointer-events', 'none');
    expect(await bar(page).evaluate((el) => el.getAnimations().length)).toBe(0);

    await focusContactHeading(page);
    await settle(page);
    await expect(bar(page)).toHaveCSS('opacity', '1');
    await expect(bar(page)).toHaveCSS('transform', IDENTITY);
    expect(await bar(page).evaluate((el) => el.getAnimations().length)).toBe(0);
  });
});

for (const locale of locales) {
  test.describe(`/${locale} Now viewing bar while typing a message on a phone`, () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('hides while a contact field has focus and returns when focus leaves the form', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await focusContactField(page, locale);
      await settle(page);
      await finishAnimations(bar(page));
      await expect(bar(page)).toHaveCSS('opacity', '0');
      await expect(bar(page)).toHaveCSS('pointer-events', 'none');

      await focusContactHeading(page);
      await settle(page);
      await finishAnimations(bar(page));
      await expect(bar(page)).toHaveCSS('opacity', '1');
      await expect(bar(page)).toHaveCSS('pointer-events', 'auto');
    });
  });
}

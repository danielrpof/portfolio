import { expect, test, type Page } from '@playwright/test';
import { sections } from '../src/lib/sections';

const locales = ['en', 'es'] as const;
const [, , third, fourth] = sections;

// A settled h2 has no transform: computed `none`, or the identity matrix.
const IDENTITY = /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/;

const sectionHeading = (page: Page, id: string) =>
  page.locator(`#${id} h2[data-entrance-heading]`);
const jumpTo = (page: Page, top: number) =>
  page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), top);

async function expectAllSectionsVisible(page: Page) {
  const headings = page.locator('section[data-entrance] h2');
  const intros = page.locator('section[data-entrance] [data-entrance-intro]');
  expect(await headings.count()).toBe(sections.length);
  for (const group of [headings, intros]) {
    for (const element of await group.all()) {
      await expect(element).toHaveCSS('opacity', '1');
      await expect(element).toHaveCSS('transform', IDENTITY);
    }
  }
}

test.describe('section entrances with motion allowed', () => {
  test.use({
    reducedMotion: 'no-preference',
    viewport: { width: 1280, height: 800 },
  });

  test('an unseen section is hidden, then arrives once it scrolls into view', async ({
    page,
  }) => {
    await page.goto('/en');
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-motion', '');
    await expect(html).toHaveAttribute('data-motion-ready', '');

    const section = page.locator(`#${third.id}`);
    const heading = sectionHeading(page, third.id);
    await expect(section).not.toHaveAttribute('data-seen');
    await expect(heading).toHaveCSS('opacity', '0');

    await section.locator('[data-entrance-mask]').scrollIntoViewIfNeeded();
    await expect(section).toHaveAttribute('data-seen', '');
    await expect(heading).toHaveCSS('opacity', '1', { timeout: 1000 });
    await expect(heading).toHaveCSS('transform', IDENTITY);
  });

  test('plays once: scrolling back and forth never replays', async ({
    page,
  }) => {
    await page.goto('/en');
    const section = page.locator(`#${third.id}`);
    const heading = sectionHeading(page, third.id);
    await section.locator('[data-entrance-mask]').scrollIntoViewIfNeeded();
    await expect(heading).toHaveCSS('opacity', '1', { timeout: 1000 });

    await jumpTo(page, 0);
    await expect(section).toHaveAttribute('data-seen', '');
    expect(await heading.evaluate((el) => getComputedStyle(el).opacity)).toBe(
      '1',
    );

    await section.locator('[data-entrance-mask]').scrollIntoViewIfNeeded();
    expect(await heading.evaluate((el) => getComputedStyle(el).opacity)).toBe(
      '1',
    );
  });

  test('every entrance animation ends within 600ms and at least one runs', async ({
    page,
  }) => {
    await page.goto('/en');
    const endTimes = await page.evaluate(async (id) => {
      const section = document.getElementById(id)!;
      const frame = () =>
        new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      section
        .querySelector('[data-entrance-mask]')!
        .scrollIntoView({ behavior: 'instant', block: 'center' });
      for (let i = 0; i < 60 && !section.hasAttribute('data-seen'); i += 1) {
        await frame();
      }
      await frame();
      return document
        .getAnimations()
        .filter((animation) => {
          const target = (animation.effect as KeyframeEffect | null)?.target;
          return (
            target !== null && target !== undefined && section.contains(target)
          );
        })
        .map((animation) =>
          Number(animation.effect!.getComputedTiming().endTime),
        );
    }, fourth.id);

    expect(endTimes.length).toBeGreaterThan(0);
    for (const endTime of endTimes) expect(endTime).toBeLessThanOrEqual(600);
  });

  test('never blocks scrolling', async ({ page }) => {
    await page.goto('/en');
    await page.mouse.move(640, 400);
    await page.mouse.wheel(0, 800);
    await expect
      .poll(() => page.evaluate(() => window.scrollY), { timeout: 500 })
      .toBeGreaterThan(0);
    for (const tag of ['html', 'body']) {
      const overflowY = await page.evaluate(
        (name) => getComputedStyle(document.querySelector(name)!).overflowY,
        tag,
      );
      expect(overflowY, tag).not.toBe('hidden');
    }
  });

  test('a deep link marks the sections above it seen so scrolling up reveals them', async ({
    page,
  }) => {
    await page.goto('/en#contact');
    await expect(page.locator('html')).toHaveAttribute('data-motion-ready', '');
    // The browser's smooth fragment scroll starts after load; wait until it
    // reaches the target before jumping back to the top.
    await expect(page.locator('#contact')).toHaveAttribute('data-seen', '');
    await jumpTo(page, 0);

    for (const section of await page.locator('[data-entrance]').all()) {
      await expect(section).toHaveAttribute('data-seen', '');
    }
    for (const heading of await page
      .locator('section[data-entrance] h2')
      .all()) {
      await expect(heading).toHaveCSS('opacity', '1', { timeout: 1000 });
    }
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  for (const locale of locales) {
    test(`nothing is hidden or animated on /${locale}`, async ({ page }) => {
      await page.goto(`/${locale}`);
      await expect(page.locator('html')).not.toHaveAttribute('data-motion');
      await expectAllSectionsVisible(page);

      await jumpTo(page, 1_000_000);
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(
        0,
      );
    });
  }
});

test.describe('JavaScript disabled', () => {
  test.use({ javaScriptEnabled: false });

  for (const locale of locales) {
    test(`every heading and intro is visible on /${locale}`, async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await expectAllSectionsVisible(page);
    });
  }
});

test.describe('failsafe when the client code never runs', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('reveals everything once the 3000ms failsafe fires', async ({
    page,
  }) => {
    // Only the script chunks are blocked, so the stylesheet still applies and
    // content really is hidden until the failsafe removes the flag.
    await page.route(/\/_next\/static\/chunks\/.*\.js(\?.*)?$/, (route) =>
      route.abort(),
    );
    await page.goto('/en');
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-motion', '');
    await expect(html).not.toHaveAttribute('data-motion-ready');
    await expect(sectionHeading(page, fourth.id)).toHaveCSS('opacity', '0');

    await expect(html).not.toHaveAttribute('data-motion', { timeout: 3500 });
    for (const heading of await page
      .locator('section[data-entrance] h2')
      .all()) {
      await expect(heading).toHaveCSS('opacity', '1', { timeout: 1000 });
    }
  });
});

test.describe('gate order', () => {
  test('the gate is a bare inline script inside <head>, before <body>', async ({
    page,
  }) => {
    const response = await page.request.get('/en');
    const html = await response.text();

    const marker = html.indexOf('data-motion');
    expect(marker).toBeGreaterThan(0);
    const opening = html.lastIndexOf('<script', marker);
    const closing = html.indexOf('</script>', marker);
    const openingTag = html.slice(opening, html.indexOf('>', opening) + 1);

    expect(openingTag).toBe('<script>');
    expect(opening).toBeGreaterThan(html.indexOf('<head'));
    expect(closing).toBeGreaterThan(marker);
    expect(closing).toBeLessThan(html.indexOf('<body'));
  });

  test('data-motion is present at DOMContentLoaded', async ({ page }) => {
    await page.route(/\/_next\/static\/chunks\/.*\.js(\?.*)?$/, (route) =>
      route.abort(),
    );
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        (window as unknown as { __motionAtDcl: boolean }).__motionAtDcl =
          document.documentElement.hasAttribute('data-motion');
      });
    });
    await page.goto('/en');
    expect(
      await page.evaluate(
        () => (window as unknown as { __motionAtDcl: boolean }).__motionAtDcl,
      ),
    ).toBe(true);
  });

  // A fresh browser context has no stored play, so this is a first visit. The
  // drop's attribute must come from the inline gate, not from a script chunk.
  test('data-needle-drop is present at DOMContentLoaded on a first visit', async ({
    page,
  }) => {
    await page.route(/\/_next\/static\/chunks\/.*\.js(\?.*)?$/, (route) =>
      route.abort(),
    );
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        (
          window as unknown as { __needleDropAtDcl: boolean }
        ).__needleDropAtDcl =
          document.documentElement.hasAttribute('data-needle-drop');
      });
    });
    await page.goto('/en');
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { __needleDropAtDcl: boolean })
            .__needleDropAtDcl,
      ),
    ).toBe(true);
  });
});

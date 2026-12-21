import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import pages from '../pages.json';
import en from '../src/messages/en.json';
import es from '../src/messages/es.json';

// Every kind of wrong address: a missing page under each language, an
// unprefixed word the proxy sends to a language first, and a path with a dot.
const WRONG_URLS = ['/en/xyz', '/es/xyz', '/proyectos', '/foo.html'];

const LINKS = [
  '/en',
  '/en/projects/drop-tracker',
  '/es',
  '/es/projects/drop-tracker',
];

for (const url of WRONG_URLS) {
  test.describe(`wrong address ${url}`, () => {
    test('answers 404 with a server-rendered body in both languages', async ({
      page,
      request,
    }) => {
      const response = await page.goto(url);
      expect(response?.status()).toBe(404);

      // The raw response, before any script runs.
      const raw = await request.get(page.url());
      expect(raw.status()).toBe(404);
      const html = await raw.text();
      expect(html).toContain('<h1');
      expect(html).toContain('<html lang="en"');
      expect(html).toContain('<section lang="en"');
      expect(html).toContain('<section lang="es"');
      for (const href of LINKS) expect(html).toContain(`href="${href}"`);
    });

    test('tells search engines not to index it', async ({ page }) => {
      await page.goto(url);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
        'content',
        /noindex/,
      );
    });
  });
}

// The page every wrong address shares, so one address stands for all of them
// in the checks below.
const WRONG = '/en/xyz';

// The home pages' layout shift budget, which the live audit also holds the 404 to.
const SHIFT_BUDGET = 0.05;

// Axe must audit WCAG A and AA, including the 2.2 AA rules.
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'phone', width: 390, height: 844 },
] as const;

declare global {
  interface Window {
    __layoutShift: number;
  }
}

const fontsReady = (page: Page) =>
  page.evaluate(() => document.fonts.ready.then(() => true));

for (const viewport of VIEWPORTS) {
  test.describe(`404 at ${viewport.name} (${viewport.width}px)`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    for (const url of ['/en/xyz', '/es/xyz']) {
      test(`axe finds no violations on ${url}`, async ({ page }) => {
        await page.goto(url);
        await fontsReady(page);

        const results = await new AxeBuilder({ page })
          .withTags(AXE_TAGS)
          .analyze();

        expect(
          results.violations.map((violation) => ({
            id: violation.id,
            targets: violation.nodes.map((node) => node.target.join(' ')),
          })),
        ).toEqual([]);
        expect(results.passes.length).toBeGreaterThan(0);
      });
    }

    for (const url of ['/en/xyz', '/es/xyz']) {
      test(`${url} stays within the layout shift budget`, async ({ page }) => {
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
        await page.goto(url);
        await fontsReady(page);
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(300);

        // Next adds no font preload links to this page, so the text paints in
        // the fallback face and then in the real one. A sentence that took two
        // lines then took one and moved the second language block, so the
        // sentence keeps two lines of room on a phone. Nothing else moves: the
        // page has no media, no entrance and no script-driven content.
        expect(await page.evaluate(() => window.__layoutShift)).toBeLessThan(
          SHIFT_BUDGET,
        );
      });
    }

    test('does not scroll sideways', async ({ page }) => {
      await page.goto(WRONG);
      await fontsReady(page);
      const { scroll, client } = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(scroll).toBeLessThanOrEqual(client);
    });
  });
}

test.describe('404 keyboard focus', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('walks the wordmark and the four links in order, each with the ring', async ({
    page,
  }) => {
    await page.goto(WRONG);
    await fontsReady(page);

    const order = ['/', ...LINKS];
    for (const href of order) {
      await page.keyboard.press('Tab');
      const focused = page.locator(':focus');
      await expect(focused).toHaveAttribute('href', href);

      const ring = await focused.evaluate((link) => {
        const style = getComputedStyle(link);
        const box = link.getBoundingClientRect();
        // The ring reaches 2px + 3px beyond the link. It must stay inside the
        // viewport and inside every ancestor that clips.
        const reach = 5;
        let inside =
          box.left - reach >= 0 &&
          box.right + reach <= document.documentElement.clientWidth;
        for (
          let el = link.parentElement;
          el && el !== document.body;
          el = el.parentElement
        ) {
          const { overflowX, overflowY } = getComputedStyle(el);
          if (overflowX === 'visible' && overflowY === 'visible') continue;
          const clip = el.getBoundingClientRect();
          if (
            box.left - reach < clip.left ||
            box.right + reach > clip.right ||
            box.top - reach < clip.top ||
            box.bottom + reach > clip.bottom
          ) {
            inside = false;
          }
        }
        return {
          style: style.outlineStyle,
          width: style.outlineWidth,
          color: style.outlineColor,
          offset: style.outlineOffset,
          inside,
        };
      });

      expect(ring, href).toEqual({
        style: 'solid',
        width: '2px',
        color: 'rgb(255, 214, 10)',
        offset: '3px',
        inside: true,
      });
    }
  });
});

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test.describe(`404 with reduced motion set to ${reducedMotion}`, () => {
    test.use({ reducedMotion });

    test('runs no animation or transition', async ({ page }) => {
      await page.goto(WRONG);
      await fontsReady(page);
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(
        0,
      );
    });
  });
}

test.describe('404 with scripts off', () => {
  test.use({ javaScriptEnabled: false });

  for (const [lang, strings] of [
    ['en', en.NotFound],
    ['es', es.NotFound],
  ] as const) {
    test(`${lang} heading, sentence and links are there and focusable`, async ({
      page,
    }) => {
      await page.goto(WRONG);
      const block = page.locator(`section[lang="${lang}"]`);
      await expect(
        block.getByRole('heading', { name: strings.title }),
      ).toBeVisible();
      await expect(block.getByText(strings.body)).toBeVisible();
      for (const name of [strings.home, strings.caseStudy]) {
        const link = block.getByRole('link', { name });
        await expect(link).toBeVisible();
        await link.focus();
        await expect(link).toBeFocused();
      }
    });
  }
});

test.describe('404 is not listed', () => {
  test('is in neither pages.json nor the sitemap', async ({
    page,
    request,
  }) => {
    for (const url of WRONG_URLS) expect(pages).not.toContain(url);

    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.status()).toBe(200);
    const xml = await sitemap.text();
    expect(xml).not.toMatch(/xyz|foo\.html|not-found|404/);

    // The 404 itself answers, so the lists above are not empty by accident.
    const response = await page.goto(WRONG);
    expect(response?.status()).toBe(404);
    expect(pages.length).toBeGreaterThan(0);
  });
});

test.describe('404 never echoes the address', () => {
  test('the body holds no part of the requested path', async ({ request }) => {
    const raw = await request.get('/en/xyz');
    expect(raw.status()).toBe(404);
    expect(await raw.text()).not.toContain('xyz');
  });
});

test.describe('404 frame and structure', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('is one page in both languages with a wordmark header only', async ({
    page,
  }) => {
    await page.goto(WRONG);

    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toHaveText(en.NotFound.title);
    await expect(page.locator('h2')).toHaveCount(1);
    await expect(page.locator('h2')).toHaveText(es.NotFound.title);
    await expect(page.locator('section[lang]')).toHaveCount(2);
    await expect(page.locator('section[lang="en"]')).toHaveCount(1);
    await expect(page.locator('section[lang="es"]')).toHaveCount(1);

    await expect(page.locator('[data-nowbar]')).toHaveCount(0);
    await expect(page.locator('nav')).toHaveCount(0);
    await expect(page.locator('footer')).toHaveCount(0);
    await expect(page.locator('header')).toHaveCount(1);
    await expect(page.locator('main')).toHaveCount(1);
    await expect(page.locator('[data-grooves]')).toHaveCount(1);

    await expect(page).toHaveTitle(
      `${en.NotFound.title} · ${es.NotFound.title}`,
    );
  });

  test('the Spanish heading looks like the English one', async ({ page }) => {
    await page.goto(WRONG);
    const look = (selector: string) =>
      page.locator(selector).evaluate((heading) => {
        const style = getComputedStyle(heading);
        return {
          size: style.fontSize,
          weight: style.fontWeight,
          lineHeight: style.lineHeight,
          letterSpacing: style.letterSpacing,
          color: style.color,
        };
      });
    expect(await look('h2')).toEqual(await look('h1'));
  });
});

test.describe('404 layout', () => {
  test('puts the languages side by side at 1280px', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(WRONG);
    await fontsReady(page);
    const english = (await page.locator('section[lang="en"]').boundingBox())!;
    const spanish = (await page.locator('section[lang="es"]').boundingBox())!;
    expect(Math.abs(english.y - spanish.y)).toBeLessThanOrEqual(1);
    expect(spanish.x).toBeGreaterThanOrEqual(english.x + english.width);
    expect(Math.abs(english.width - spanish.width)).toBeLessThanOrEqual(1);
  });

  test.describe('at 375px', () => {
    test.use({ viewport: { width: 375, height: 667 } });

    test('stacks the languages, wraps the Spanish links and scrolls nowhere sideways', async ({
      page,
    }) => {
      await page.goto(WRONG);
      await fontsReady(page);

      const english = (await page.locator('section[lang="en"]').boundingBox())!;
      const spanish = (await page.locator('section[lang="es"]').boundingBox())!;
      expect(spanish.y).toBeGreaterThanOrEqual(english.y + english.height);
      expect(spanish.x).toBe(english.x);

      const links = page.locator('section[lang="es"] a');
      const first = (await links.nth(0).boundingBox())!;
      const second = (await links.nth(1).boundingBox())!;
      expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);

      const { scroll, client } = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(scroll).toBeLessThanOrEqual(client);
    });

    test('keeps the Spanish heading to two lines', async ({ page }) => {
      await page.goto(WRONG);
      await fontsReady(page);
      const lines = await page.locator('h2').evaluate((heading) => {
        const lineHeight = parseFloat(getComputedStyle(heading).lineHeight);
        return Math.round(heading.getBoundingClientRect().height / lineHeight);
      });
      expect(lines).toBeLessThanOrEqual(2);
    });
  });
});

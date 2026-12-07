import { expect, test, type Locator, type Page } from '@playwright/test';
import en from '../src/messages/en.json';
import es from '../src/messages/es.json';
import { sections } from '../src/lib/sections';
import { settleNeedleDrop } from './needle-drop-helpers';

const messages = { en, es };
const locales = ['en', 'es'] as const;

// Distinct rounded top edges of the given boxes, with how many boxes sit on each.
async function rowCounts(links: Locator) {
  const count = await links.count();
  const rows = new Map<number, number>();
  for (let i = 0; i < count; i += 1) {
    const box = await links.nth(i).boundingBox();
    if (!box) throw new Error(`link ${i + 1} has no box`);
    const y = Math.round(box.y);
    rows.set(y, (rows.get(y) ?? 0) + 1);
  }
  return [...rows.values()];
}

for (const locale of locales) {
  test.describe(`/${locale} shell`, () => {
    const m = messages[locale];
    const tracklist = (page: Page) =>
      page.getByRole('navigation', { name: m.Tracklist.label });

    test('every registry id appears exactly once as an element id', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      for (const { id } of sections) {
        await expect(page.locator(`[id="${id}"]`)).toHaveCount(1);
      }
    });

    test('the Tracklist lists the sections in registry order', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const links = tracklist(page).getByRole('link');
      await expect(links).toHaveCount(sections.length);
      for (const [i, { id, key }] of sections.entries()) {
        const link = links.nth(i);
        await expect(link).toHaveAttribute('href', `#${id}`);
        await expect(link).toContainText(String(i + 1));
        await expect(link).toContainText(m.Sections[key].title);
      }
    });

    test('a Tracklist link takes the visitor to its section', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await tracklist(page).getByRole('link').nth(3).click();
      await expect(page).toHaveURL(/#skills$/);
      await expect(page.locator('#skills')).toBeInViewport();
    });

    test('the Tracklist is two rows of three below 860px and one row at 860px', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const links = tracklist(page).getByRole('link');
      await page.setViewportSize({ width: 859, height: 900 });
      expect(await rowCounts(links)).toEqual([3, 3]);
      await page.setViewportSize({ width: 860, height: 900 });
      expect(await rowCounts(links)).toEqual([6]);
    });

    for (const [width, height] of [
      [320, 568],
      [1280, 800],
    ] as const) {
      test(`no horizontal scroll and 44px Tracklist links at ${width}x${height}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height });
        await page.goto(`/${locale}`);
        await settleNeedleDrop(page);
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
        const links = tracklist(page).getByRole('link');
        const count = await links.count();
        for (let i = 0; i < count; i += 1) {
          const box = await links.nth(i).boundingBox();
          expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
        }
      });
    }

    for (const [width, height] of [
      [390, 844],
      [1280, 800],
    ] as const) {
      test(`the Tracklist closes the hero at ${width}x${height}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height });
        await page.goto(`/${locale}`);
        // The calls to action rise into place during the needle drop, so the
        // boxes are read once it has ended.
        await settleNeedleDrop(page);
        const hero = page.locator('[data-hero]');
        await expect(hero).toHaveCount(1);
        await expect(
          hero.getByRole('navigation', { name: m.Tracklist.label }),
        ).toHaveCount(1);

        const nav = await tracklist(page).boundingBox();
        const ctas = await page.locator('[data-hero-ctas]').boundingBox();
        const heroBox = await hero.boundingBox();
        if (!nav || !ctas || !heroBox) throw new Error('missing box');
        expect(Math.round(nav.y)).toBeGreaterThanOrEqual(
          Math.round(ctas.y + ctas.height),
        );
        expect(Math.round(nav.y + nav.height)).toBeLessThanOrEqual(
          Math.round(heroBox.y + heroBox.height),
        );
      });
    }

    test('the grooves sit once, inside the hero frame only', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const grooves = page.locator('[data-grooves]');
      await expect(grooves).toHaveCount(1);
      await expect(grooves.locator('circle')).toHaveCount(14);
      const placement = await page.evaluate(() => {
        const el = document.querySelector('[data-grooves]');
        const h1 = document.querySelector('h1');
        const frame = el?.parentElement ?? null;
        return {
          frameHoldsH1: !!frame && !!h1 && frame.contains(h1),
          inSection: !!el?.closest('section'),
          inFooter: !!el?.closest('footer'),
        };
      });
      expect(placement).toEqual({
        frameHoldsH1: true,
        inSection: false,
        inFooter: false,
      });
    });

    test('the hero-end marker sits between the hero frame and the first section', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const marker = page.locator('[data-hero-end]');
      await expect(marker).toHaveCount(1);
      await expect(marker).toHaveAttribute('aria-hidden', 'true');
      const order = await page.evaluate((firstId) => {
        const el = document.querySelector('[data-hero-end]');
        const frame = document.querySelector('[data-grooves]')?.parentElement;
        const first = document.getElementById(firstId);
        if (!el || !frame || !first) return null;
        const follows = (a: Element, b: Element) =>
          !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
        return {
          afterFrame: follows(frame, el),
          beforeFirst: follows(el, first),
        };
      }, sections[0].id);
      expect(order).toEqual({ afterFrame: true, beforeFirst: true });
    });
  });
}

for (const locale of locales) {
  test.describe(`/${locale} CV link`, () => {
    const m = messages[locale];
    const href = `/cv/daniel-restrepo-cv-${locale}.pdf`;
    const cvLink = (page: Page) =>
      page.locator('header').getByRole('link', { name: /^CV\s/ });
    test('the CV link points at the placeholder PDF and opens in a new tab', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const link = page.locator('header').getByRole('link', {
        // Name matching is whitespace-normalised, so only the words are pinned.
        name: m.TopBar.cv + ' ' + m.TopBar.cvHint,
        exact: true,
      });
      await expect(link).toHaveCount(1);
      await expect(link).toHaveAttribute('href', href);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', /\bnoopener\b/);
      await expect(link).toHaveText(new RegExp(`^${m.TopBar.cv}`));
    });

    test('the placeholder PDF is served as a noindex PDF', async ({ page }) => {
      const response = await page.request.get(href);
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toBe('application/pdf');
      expect(response.headers()['x-robots-tag']).toBe('noindex');
      const body = (await response.body()).toString('latin1');
      expect(body.startsWith('%PDF-')).toBe(true);
      expect(body.trim().endsWith('%%EOF')).toBe(true);
      const offset = Number(/startxref\s+(\d+)/.exec(body)?.[1]);
      expect(body.slice(offset, offset + 4)).toBe('xref');
    });

    test('the CV link keeps 44px and one line at 320px', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto(`/${locale}`);
      const link = cvLink(page);
      const box = await link.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      await expect(link).toHaveCSS('white-space', 'nowrap');
    });

    test('the keyboard focus ring sits 3px off the pill', async ({ page }) => {
      await page.goto(`/${locale}`);
      const link = cvLink(page);
      for (let i = 0; i < 30; i += 1) {
        await page.keyboard.press('Tab');
        if (await link.evaluate((el) => el === document.activeElement)) break;
      }
      await expect(link).toBeFocused();
      await expect(link).toHaveCSS('outline-style', 'solid');
      await expect(link).toHaveCSS('outline-width', '2px');
      await expect(link).toHaveCSS('outline-offset', '3px');
      await expect(link).toHaveCSS('outline-color', 'rgb(255, 214, 10)');
    });
  });
}

for (const locale of locales) {
  test.describe(`/${locale} Top bar`, () => {
    const m = messages[locale];
    const header = (page: Page) => page.locator('header');
    const sectionsNav = (page: Page) =>
      page.getByRole('navigation', { name: m.TopBar.sectionsLabel });
    const languageNav = (page: Page) =>
      page.getByRole('navigation', { name: m.LocaleSwitch.label });

    test('the Top bar holds the wordmark, six registry links, the switch and the CV link', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`/${locale}`);
      await expect(header(page)).toHaveCount(1);
      const wordmark = header(page).getByRole('link', {
        name: m.TopBar.wordmark,
        exact: true,
      });
      await expect(wordmark).toHaveAttribute('href', `/${locale}`);

      const links = sectionsNav(page).getByRole('link');
      await expect(links).toHaveCount(sections.length);
      for (const [i, { id, key }] of sections.entries()) {
        const link = links.nth(i);
        await expect(link).toHaveAttribute('href', `/${locale}#${id}`);
        await expect(link).toHaveText(m.Sections[key].title);
      }

      const hrefs = await header(page)
        .getByRole('link')
        .evaluateAll((els) => els.map((el) => el.getAttribute('href') ?? ''));
      for (const href of hrefs) {
        expect(href).not.toBe('');
        expect(href).not.toBe('#');
        expect(href).not.toMatch(/github\.com|linkedin\.com/);
      }

      // DOM order: wordmark, Sections nav, language switch, CV link.
      const positions = await header(page).evaluate((el) => {
        const all = [...el.querySelectorAll('*')];
        const idx = (node: Element | null) => (node ? all.indexOf(node) : -1);
        const navs = [...el.querySelectorAll('nav')];
        return {
          wordmark: idx(el.querySelector('a')),
          sections: idx(navs[0] ?? null),
          language: idx(navs[1] ?? null),
          cv: idx(el.querySelector('a[target="_blank"]')),
        };
      });
      expect(positions.wordmark).toBeLessThan(positions.sections);
      expect(positions.sections).toBeLessThan(positions.language);
      expect(positions.language).toBeLessThan(positions.cv);
    });

    if (locale === 'es') {
      test('accented section names arrive exactly as written', async ({
        page,
      }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto('/es');
        const links = sectionsNav(page).getByRole('link');
        const text = async (i: number) =>
          ((await links.nth(i).textContent()) ?? '').normalize('NFC');
        expect(await text(1)).toBe('Cómo trabajo'.normalize('NFC'));
        expect(await text(4)).toBe('Sobre mí'.normalize('NFC'));
      });
    }

    test('below 860px only the wordmark, the switch and the CV link remain', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 859, height: 900 });
      await page.goto(`/${locale}`);
      await expect(sectionsNav(page)).toHaveCount(0);
      await expect(
        header(page).getByRole('link', {
          name: m.TopBar.wordmark,
          exact: true,
        }),
      ).toBeVisible();
      await expect(languageNav(page)).toBeVisible();
      await expect(
        header(page).getByRole('link', { name: /^CV\s/ }),
      ).toBeVisible();
      await page.setViewportSize({ width: 860, height: 900 });
      await expect(sectionsNav(page)).toBeVisible();
      await expect(sectionsNav(page).getByRole('link')).toHaveCount(6);
    });

    for (const width of [860, 320]) {
      test(`the Top bar does not overflow at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/${locale}`);
        const metrics = await page.evaluate(() => {
          const el = document.querySelector('header');
          return {
            header: (el?.scrollWidth ?? 0) - (el?.clientWidth ?? 0),
            document:
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          };
        });
        expect(metrics.header).toBeLessThanOrEqual(0);
        expect(metrics.document).toBeLessThanOrEqual(0);
      });
    }

    test('no section link collides with the switch or the CV link at 860px', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 860, height: 800 });
      await page.goto(`/${locale}`);
      const links = sectionsNav(page).getByRole('link');
      const others = [
        languageNav(page),
        header(page).getByRole('link', { name: /^CV\s/ }),
      ];
      const headerBox = await header(page).boundingBox();
      if (!headerBox) throw new Error('header has no box');
      const apart = (
        a: { x: number; y: number; width: number; height: number },
        b: { x: number; y: number; width: number; height: number },
      ) =>
        a.x + a.width <= b.x ||
        b.x + b.width <= a.x ||
        a.y + a.height <= b.y ||
        b.y + b.height <= a.y;
      for (let i = 0; i < sections.length; i += 1) {
        const box = await links.nth(i).boundingBox();
        if (!box) throw new Error(`section link ${i + 1} has no box`);
        expect(box.x).toBeGreaterThanOrEqual(headerBox.x);
        expect(box.x + box.width).toBeLessThanOrEqual(
          headerBox.x + headerBox.width,
        );
        for (const other of others) {
          const otherBox = await other.boundingBox();
          if (!otherBox) throw new Error('missing box');
          expect(apart(box, otherBox)).toBe(true);
        }
      }
    });

    test('the Top bar scrolls away with the page', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`/${locale}`);
      await page.evaluate(() =>
        window.scrollTo({ top: 1500, behavior: 'instant' }),
      );
      const result = await page.evaluate(() => {
        const el = document.querySelector('header');
        return {
          top: el?.getBoundingClientRect().top ?? 0,
          position: el ? getComputedStyle(el).position : '',
        };
      });
      expect(result.top).toBeLessThan(0);
      expect(['fixed', 'sticky']).not.toContain(result.position);
    });
  });
}

import { expect, test, type Page } from '@playwright/test';
import pages from '../pages.json';

const LIMIT = 0.05;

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

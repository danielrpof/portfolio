import { expect, test } from '@playwright/test';

for (const path of ['/en', '/es']) {
  test.describe(`fonts on ${path}`, () => {
    test('preloads exactly two same-origin font files', async ({ page }) => {
      await page.goto(path);

      const hrefs = await page
        .locator('link[rel="preload"][as="font"]')
        .evaluateAll((links) =>
          links.map((link) => link.getAttribute('href') ?? ''),
        );

      expect(hrefs).toHaveLength(2);
      for (const href of hrefs) {
        expect(href.startsWith('/_next/static/media/')).toBe(true);
        expect(href.endsWith('.woff2')).toBe(true);
      }
    });

    test('makes no request to a third-party host', async ({
      page,
      baseURL,
    }) => {
      const origin = new URL(baseURL ?? 'http://localhost:3000').origin;
      const urls: string[] = [];
      page.on('request', (request) => urls.push(request.url()));

      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);

      expect(urls.length).toBeGreaterThan(0);
      for (const url of urls) {
        expect(
          url.startsWith('data:') || new URL(url).origin === origin,
          `unexpected request: ${url}`,
        ).toBe(true);
      }
    });

    test('applies Chillax to headings and Satoshi to body text', async ({
      page,
    }) => {
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);

      const families = await page.evaluate(() => ({
        h1: getComputedStyle(document.querySelector('h1') as Element)
          .fontFamily,
        body: getComputedStyle(document.body).fontFamily,
      }));

      expect(families.h1.toLowerCase()).toContain('chillax');
      expect(families.body.toLowerCase()).toContain('satoshi');
    });
  });
}

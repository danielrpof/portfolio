import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import pages from '../pages.json';
import { siteConfig } from '../src/lib/site-config';

const LOCALES = ['en', 'es'] as const;

// A page path is `/<locale>` or `/<locale>/<rest>`.
const localeOf = (path: string) =>
  path.split('/')[1] as (typeof LOCALES)[number];

const content = (page: Page, selector: string) =>
  page.locator(`head meta[${selector}]`).getAttribute('content');

// The red channel above this is text. The ground (red 0x2b) and the rings
// (at most red 0x5a) stay below it; the lightest text is red 0xb8.
const INK = 0x70;

test.describe('preview image tags', () => {
  for (const path of pages) {
    test(`${path} links its own language's image on the site origin`, async ({
      page,
    }) => {
      await page.goto(path);
      const locale = localeOf(path);
      const image = await content(page, 'property="og:image"');
      expect(image).not.toBeNull();
      const url = new URL(image ?? '');
      expect(url.origin).toBe(new URL(siteConfig.siteUrl).origin);
      expect(url.pathname).toBe(`/${locale}/opengraph-image`);

      expect(await content(page, 'property="og:image:width"')).toBe('1200');
      expect(await content(page, 'property="og:image:height"')).toBe('630');
      expect(await content(page, 'name="twitter:card"')).toBe(
        'summary_large_image',
      );
      expect(await content(page, 'name="twitter:image"')).toBe(image);
    });
  }

  test('the case study shares the image of its language home page', async ({
    page,
  }) => {
    for (const locale of LOCALES) {
      await page.goto(`/${locale}`);
      const home = await content(page, 'property="og:image"');
      await page.goto(`/${locale}/projects/drop-tracker`);
      expect(await content(page, 'property="og:image"')).toBe(home);
    }
  });
});

test.describe('preview image build output', () => {
  test('prerenders one image per language', () => {
    const manifest = JSON.parse(
      readFileSync(
        join(process.cwd(), '.next/prerender-manifest.json'),
        'utf8',
      ),
    ) as { routes: Record<string, unknown> };
    expect(Object.keys(manifest.routes)).toEqual(
      expect.arrayContaining(['/en/opengraph-image', '/es/opengraph-image']),
    );
  });
});

test.describe('preview image file', () => {
  for (const locale of LOCALES) {
    test(`/${locale} serves a 1200 by 630 PNG with no ink in the gap or past the margins`, async ({
      page,
      request,
    }) => {
      // Take the address from the page, so the test follows the real link.
      await page.goto(`/${locale}`);
      const image = new URL((await content(page, 'property="og:image"')) ?? '');
      const target = `${image.pathname}${image.search}`;

      const response = await request.get(target);
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toBe('image/png');
      const body = await response.body();
      expect(body.subarray(1, 4).toString('ascii')).toBe('PNG');
      expect(body.readUInt32BE(16)).toBe(1200);
      expect(body.readUInt32BE(20)).toBe(630);

      const scan = await page.evaluate(
        async ({ src, threshold }) => {
          const img = new Image();
          img.src = src;
          await img.decode();
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const context = canvas.getContext('2d');
          if (!context) throw new Error('no 2d context');
          context.drawImage(img, 0, 0);
          const { data, width, height } = context.getImageData(
            0,
            0,
            img.width,
            img.height,
          );
          let minX = width;
          let minY = height;
          let maxX = -1;
          let maxY = -1;
          let bandInk = 0;
          for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
              if (data[(y * width + x) * 4] <= threshold) continue;
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
              if (y >= 500 && y < 536) bandInk++;
            }
          }
          return { width, height, minX, minY, maxX, maxY, bandInk };
        },
        { src: target, threshold: INK },
      );

      expect(scan.width).toBe(1200);
      expect(scan.height).toBe(630);
      // The headline box ends at y=500 and the tag starts at y=536: nothing
      // is drawn between, which a third headline line would break.
      expect(scan.bandInk).toBe(0);
      // Ink stays inside the safe area.
      expect(scan.minX).toBeGreaterThanOrEqual(68);
      expect(scan.maxX).toBeLessThanOrEqual(1128);
      expect(scan.minY).toBeGreaterThanOrEqual(56);
      expect(scan.maxY).toBeLessThanOrEqual(572);
    });
  }
});

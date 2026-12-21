import { expect, test, type Page } from '@playwright/test';
import { PALETTE } from '../src/lib/palette';

const icons = [
  { path: '/icon.svg', type: /^image\/svg\+xml/ },
  { path: '/favicon.ico', type: /^image\/(x-icon|vnd\.microsoft\.icon)/ },
  { path: '/icon1.png', type: /^image\/png/ },
  { path: '/apple-icon.png', type: /^image\/png/ },
];

test.describe('icons', () => {
  for (const { path, type } of icons) {
    test(`serves ${path} directly, without a redirect`, async ({ request }) => {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toMatch(type);
      expect((await response.body()).length).toBeGreaterThan(0);
    });
  }

  test('links the SVG icon from the head', async ({ page }) => {
    await page.goto('/en');
    await expect(
      page.locator('head link[rel="icon"][href^="/icon.svg"]'),
    ).toHaveCount(1);
  });

  test('links every icon from the head, in the order Next emits them', async ({
    page,
  }) => {
    await page.goto('/en');
    const links = await page
      .locator('head link[rel="icon"], head link[rel="apple-touch-icon"]')
      .evaluateAll((nodes) =>
        nodes.map((node) => ({
          rel: node.getAttribute('rel') ?? '',
          href: node.getAttribute('href') ?? '',
          sizes: node.getAttribute('sizes') ?? '',
        })),
      );
    const order = links
      .map(({ rel, href, sizes }) => `${rel} ${href} [${sizes}]`)
      .join(' | ');
    console.log(`icon link order: ${order}`);
    test
      .info()
      .annotations.push({ type: 'icon link order', description: order });

    const hrefs = links.map(({ href }) => href);
    for (const { path } of icons) {
      expect(
        hrefs.some((href) => href.startsWith(path)),
        path,
      ).toBe(true);
    }
  });
});

type Measure = { label: number; ring: number };

// Draws /icon.svg into a canvas of the given size and counts, by nearest
// palette colour, the label pixels in the central half of the canvas and the
// ring pixels that sit outside the label circle.
async function measure(page: Page, size: number): Promise<Measure> {
  return page.evaluate(
    async ({ size, palette }) => {
      const rgb = (hex: string) =>
        [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
      const candidates = {
        bg: rgb(palette.bg),
        surface: rgb(palette.surface),
        ring: rgb(palette.muted),
        label: rgb(palette.hi),
      };

      const image = new Image();
      image.src = '/icon.svg';
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('no 2d canvas');
      context.drawImage(image, 0, 0, size, size);
      const { data } = context.getImageData(0, 0, size, size);

      const labelRadius = (12.5 / 64) * size;
      const centre = size / 2;
      const low = size / 4;
      const high = (3 * size) / 4;
      const counts = { label: 0, ring: 0 };

      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          const at = (y * size + x) * 4;
          // Skip the transparent corners of the rounded tile.
          if (data[at + 3] < 128) continue;
          let nearest = 'bg';
          let best = Infinity;
          for (const [name, colour] of Object.entries(candidates)) {
            const distance =
              (data[at] - colour[0]) ** 2 +
              (data[at + 1] - colour[1]) ** 2 +
              (data[at + 2] - colour[2]) ** 2;
            if (distance < best) {
              best = distance;
              nearest = name;
            }
          }
          const fromCentre = Math.hypot(x + 0.5 - centre, y + 0.5 - centre);
          if (
            nearest === 'label' &&
            x >= low &&
            x < high &&
            y >= low &&
            y < high
          ) {
            counts.label += 1;
          }
          if (nearest === 'ring' && fromCentre > labelRadius) counts.ring += 1;
        }
      }
      return counts;
    },
    { size, palette: PALETTE },
  );
}

test.describe('legibility', () => {
  // The central region is the middle half of the canvas: 8 x 8 pixels at 16
  // and 16 x 16 at 32, so the label count can reach its floor in both.
  for (const { size, label, ring } of [
    { size: 16, label: 24, ring: 8 },
    { size: 32, label: 90, ring: 40 },
  ]) {
    test(`reads as a record at ${size}px`, async ({ page }) => {
      await page.goto('/en');
      const counts = await measure(page, size);
      console.log(
        `icon at ${size}px: ${counts.label} label pixels in the centre, ${counts.ring} ring pixels outside the label`,
      );
      test.info().annotations.push({
        type: `icon ${size}px`,
        description: `label ${counts.label}, ring ${counts.ring}`,
      });
      expect(counts.label).toBeGreaterThanOrEqual(label);
      expect(counts.ring).toBeGreaterThanOrEqual(ring);
    });
  }
});

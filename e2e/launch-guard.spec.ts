import { expect, test, type Page } from '@playwright/test';
import pages from '../pages.json';
import { siteConfig } from '../src/lib/site-config.ts';

// This guard is inert until the launch switch flips, by design: before launch
// it only records how many placeholder markers each page still shows. Once
// `siteConfig.launched` is true, any marker on any listed page fails the run.
// Set LAUNCH_DRY_RUN=1 to treat the site as launched and list what would still
// block a launch, without flipping the switch.
const launched: boolean =
  siteConfig.launched || process.env.LAUNCH_DRY_RUN === '1';

const countMarkers = (page: Page) =>
  page.evaluate(() => document.querySelectorAll('[data-placeholder]').length);

for (const url of pages) {
  test(`${url} shows no placeholder marker once launched`, async ({ page }) => {
    await page.goto(url);

    const count = await countMarkers(page);
    test.info().annotations.push({
      type: 'placeholder markers',
      description: `${url}: ${count}`,
    });

    if (launched) {
      expect(count, `placeholder markers left on ${url}`).toBe(0);
    }
  });

  test(`${url} writes every placeholder marker as an empty attribute`, async ({
    page,
  }) => {
    await page.goto(url);

    const values = await page.evaluate(() =>
      [...document.querySelectorAll('[data-placeholder]')].map((element) =>
        element.getAttribute('data-placeholder'),
      ),
    );

    expect(values.filter((value) => value !== '')).toEqual([]);
  });
}

test('the scan sees a marker that is injected', async ({ page }) => {
  await page.goto('/en');
  const before = await countMarkers(page);

  await page.evaluate(() => {
    const marker = document.createElement('div');
    marker.setAttribute('data-placeholder', '');
    document.body.append(marker);
  });

  expect(await countMarkers(page)).toBe(before + 1);
});

test('the CV links in the top bar and the hero carry the marker while the CV is a stand-in', async ({
  page,
}) => {
  test.skip(!siteConfig.placeholderCv, 'the CV files are final');
  await page.goto('/en');

  await expect(page.locator('header a[href$=".pdf"]')).toHaveAttribute(
    'data-placeholder',
    '',
  );
  await expect(page.locator('[data-hero] a[href$=".pdf"]')).toHaveAttribute(
    'data-placeholder',
    '',
  );
});

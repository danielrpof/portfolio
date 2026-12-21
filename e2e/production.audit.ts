import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import pages from '../pages.json';
import { siteConfig } from '../src/lib/site-config';

// The production audit. It only reads pages: it never fills a field, clicks a
// submit control or posts a form, so a run can send no email. Playwright runs
// the tests of one file in the order written, so the deployed-commit check at
// the end runs after every scan.

// Axe must audit WCAG A and AA, including the 2.2 AA rules.
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

// The 404 page is the same document for every unmatched URL, so one path per
// language stands for it. Both are also named in lighthouserc.cjs.
const NOT_FOUND_PATHS = [
  '/en/this-page-does-not-exist',
  '/es/esta-pagina-no-existe',
];

const sizes = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
] as const;

test.use({ reducedMotion: 'reduce' });

const fontsReady = (page: Page) =>
  page.evaluate(() => document.fonts.ready.then(() => true));

// Runs axe and checks the page: no violation at all, and the colour contrast
// rule must be one of the rules axe ran, so a change to the tag list cannot
// silently drop the contrast check.
async function expectAccessible(
  page: Page,
  testInfo: TestInfo,
  label: string,
): Promise<void> {
  await fontsReady(page);
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();

  const ran = [
    ...results.passes,
    ...results.violations,
    ...results.incomplete,
  ].some((rule) => rule.id === 'color-contrast');
  expect(ran, `${label}: axe did not run the color-contrast rule`).toBe(true);

  const contrast = results.violations.filter(
    (rule) => rule.id === 'color-contrast',
  );
  expect(
    contrast.map((rule) => rule.nodes.map((node) => node.target.join(' '))),
    `${label}: color-contrast violations`,
  ).toEqual([]);

  // What axe could not decide on its own is kept with the report.
  const undecided = results.incomplete
    .filter((rule) => rule.id === 'color-contrast')
    .flatMap((rule) => rule.nodes.map((node) => node.target.join(' ')));
  if (undecided.length > 0) {
    await testInfo.attach(`color-contrast undecided: ${label}`, {
      body: JSON.stringify(undecided, null, 2),
      contentType: 'application/json',
    });
  }

  const violations = results.violations.map((rule) => ({
    id: rule.id,
    targets: rule.nodes.map((node) => node.target.join(' ')),
  }));
  expect(violations, `${label}: axe violations`).toEqual([]);
  expect(results.passes.length).toBeGreaterThan(0);
}

for (const url of pages) {
  for (const { width, height } of sizes) {
    test(`axe finds no violations on ${url} at ${width}px`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height });
      await page.goto(url);
      await expectAccessible(page, testInfo, `${url} at ${width}px`);
    });
  }
}

for (const path of NOT_FOUND_PATHS) {
  for (const { width, height } of sizes) {
    test(`the 404 at ${path} answers 404 and is accessible at ${width}px`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height });
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
      await expect(page.locator('h1')).toBeVisible();
      expect(
        await page.evaluate(() => document.getAnimations().length),
        `${path} at ${width}px runs an animation`,
      ).toBe(0);
      await expectAccessible(page, testInfo, `${path} at ${width}px`);
    });
  }
}

test('the home page sends its page view to analytics without a redirect and sets no cookie', async ({
  page,
  context,
}) => {
  const viewResponse = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname.endsWith('/view'),
  );
  await page.goto('/en');
  const view = await viewResponse;

  expect(view.status(), `view request ${view.url()}`).toBeGreaterThanOrEqual(
    200,
  );
  expect(view.status(), `view request ${view.url()}`).toBeLessThan(300);
  expect(view.request().redirectedFrom()).toBeNull();

  await page.goto('/es');
  await page.waitForLoadState('networkidle');
  expect(await context.cookies()).toEqual([]);
});

test('every absolute URL in the head is on the audited origin', async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;

  for (const url of pages) {
    await page.goto(url);

    const links = await page
      .locator(
        'head link[rel="canonical"], head link[rel="alternate"][hreflang], head meta[property="og:image"], head meta[property="og:url"], head meta[name="twitter:image"]',
      )
      .evaluateAll((nodes) =>
        nodes.map(
          (node) => node.getAttribute('href') ?? node.getAttribute('content'),
        ),
      );
    const structured = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((nodes) =>
        nodes.map((node) => {
          const data = JSON.parse(node.textContent ?? '{}') as {
            url?: unknown;
          };
          return typeof data.url === 'string' ? data.url : null;
        }),
      );

    const found = [...links, ...structured].filter(
      (value): value is string => value !== null,
    );
    expect(found.length, `${url}: no head URLs found`).toBeGreaterThan(0);
    for (const value of found) {
      expect(new URL(value).origin, `${url}: ${value}`).toBe(origin);
    }
  }
});

// Declared last on purpose: it runs after every scan above, so a deploy that
// changes while the audit runs is caught here.
test('production serves the commit this run was dispatched from', async ({
  page,
}) => {
  const expected = process.env.AUDIT_EXPECTED_SHA ?? '';
  expect(
    /^[0-9a-f]{40}$/.test(expected),
    'AUDIT_EXPECTED_SHA must be set to the 40-character commit SHA this run audits',
  ).toBe(true);

  const prefix = `${siteConfig.repoUrl}/commit/`;
  for (const url of pages) {
    await page.goto(url);
    const href = await page
      .locator(`footer a[href^="${prefix}"]`)
      .first()
      .getAttribute('href');
    expect(
      href,
      `${url}: the footer has no commit link, so the deployed commit cannot be read`,
    ).not.toBeNull();
    const served = href!.slice(prefix.length);
    expect(
      served,
      `${url}: production serves commit ${served} but AUDIT_EXPECTED_SHA is ${expected}. Production is serving another deploy.`,
    ).toBe(expected);
  }
});

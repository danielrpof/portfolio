import { expect, test, type Page } from '@playwright/test';
import en from '../src/messages/en.json';
import es from '../src/messages/es.json';

const messages = { en, es };
const locales = ['en', 'es'] as const;

// Locale URLs are matched on the pathname, accepting a trailing slash.
const pathnameOf = (page: Page) => new URL(page.url()).pathname;

// Chromium sends its own Accept-Language on page navigations and ignores the
// context-level extraHTTPHeaders for them, so the header is set on each request.
async function setAcceptLanguage(page: Page, value: string) {
  await page.route('**/*', (route) =>
    route.continue({
      headers: { ...route.request().headers(), 'accept-language': value },
    }),
  );
}

test.describe('root negotiation from Accept-Language', () => {
  const cases: Array<{ header: string; expected: 'en' | 'es' }> = [
    { header: 'es-ES,es;q=0.9', expected: 'es' },
    { header: 'es-CO', expected: 'es' },
    { header: 'fr-FR,es;q=0.9,en;q=0.8', expected: 'es' },
    { header: 'fr-FR', expected: 'en' },
    { header: '', expected: 'en' },
  ];

  for (const { header, expected } of cases) {
    test.describe(`Accept-Language "${header}"`, () => {
      test(`/ ends on /${expected}`, async ({ page }) => {
        await setAcceptLanguage(page, header);
        await page.goto('/');
        expect(pathnameOf(page)).toMatch(new RegExp(`^/${expected}/?$`));
      });
    });
  }
});

test.describe('saved preference', () => {
  test('NEXT_LOCALE beats Accept-Language at /', async ({ page, context }) => {
    await setAcceptLanguage(page, 'es');
    await context.addCookies([
      { name: 'NEXT_LOCALE', value: 'en', url: 'http://localhost:3000' },
    ]);
    await page.goto('/');
    expect(pathnameOf(page)).toMatch(/^\/en\/?$/);
  });
});

test('a direct visit to /es sets no locale cookie', async ({
  page,
  context,
}) => {
  await page.goto('/es');
  const cookies = await context.cookies();
  expect(cookies.find((cookie) => cookie.name === 'NEXT_LOCALE')).toBe(
    undefined,
  );
});

test('an invalid cookie is ignored and never rewritten', async ({
  request,
}) => {
  const response = await request.get('/', {
    headers: { Cookie: 'NEXT_LOCALE=garbage', 'Accept-Language': 'es' },
    maxRedirects: 0,
  });
  expect([307, 308]).toContain(response.status());
  expect(response.headers()['location']).toMatch(/\/es$/);
  expect(response.headers()['set-cookie']).toBeUndefined();
});

test.describe('unknown locales', () => {
  for (const path of ['/fr', '/en-US']) {
    test(`${path} ends in a 404`, async ({ page }) => {
      // The proxy first redirects the unprefixed path; the prefixed result is the 404.
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
    });
  }
});

test.describe('trailing slash', () => {
  test('/en/ redirects to /en', async ({ request }) => {
    const response = await request.get('/en/', { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers()['location']).toMatch(/\/en$/);
  });

  test('/en answers 200', async ({ request }) => {
    const response = await request.get('/en', { maxRedirects: 0 });
    expect(response.status()).toBe(200);
  });
});

for (const locale of locales) {
  test.describe(`/${locale}`, () => {
    test('has the locale as html lang and the localized heading', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(
        page.getByRole('heading', {
          level: 1,
          name: messages[locale].Hero.name,
        }),
      ).toBeVisible();
    });

    test('footer shows the local-build string', async ({ page }) => {
      await page.goto(`/${locale}`);
      await expect(page.getByRole('contentinfo')).toHaveText(
        messages[locale].Footer.local,
      );
    });

    test('is marked noindex', async ({ page }) => {
      await page.goto(`/${locale}`);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
        'content',
        /noindex/,
      );
    });
  });
}

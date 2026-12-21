import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import pages from '../pages.json';
import { siteConfig } from '../src/lib/site-config';
import en from '../src/messages/en.json';
import es from '../src/messages/es.json';

const messages = { en, es };
type Locale = keyof typeof messages;

// A page path is `/<locale>` or `/<locale>/<rest>`.
function split(path: string): { locale: Locale; rest: string } {
  const [, locale, ...rest] = path.split('/');
  return {
    locale: locale as Locale,
    rest: rest.length > 0 ? `/${rest.join('/')}` : '',
  };
}

// What each page must say about itself, read from the message files.
function expectation(path: string) {
  const { locale, rest } = split(path);
  const { Metadata, CaseStudy } = messages[locale];
  return rest === ''
    ? { title: Metadata.title, description: Metadata.description }
    : { title: CaseStudy.metaTitle, description: CaseStudy.metaDescription };
}

// The hreflang links of the page as a set keyed by language, so the order
// they appear in is not part of what is checked.
async function alternates(page: Page) {
  const links = await page
    .locator('head link[rel="alternate"][hreflang]')
    .evaluateAll((nodes) =>
      nodes.map((node) => [
        node.getAttribute('hreflang') ?? '',
        node.getAttribute('href') ?? '',
      ]),
    );
  return Object.fromEntries(links) as Record<string, string>;
}

const meta = (page: Page, selector: string) =>
  page.locator(`head meta[${selector}]`);

test.describe('page head', () => {
  for (const path of pages) {
    const { locale, rest } = split(path);

    test(`${path} serves its own title, description and links`, async ({
      page,
      request,
    }) => {
      const { title, description } = expectation(path);

      // The served HTML, before any script runs.
      const raw = await (await request.get(path)).text();
      expect(raw.match(/<title>/g)).toHaveLength(1);
      expect(raw.match(/<meta name="description"/g)).toHaveLength(1);

      await page.goto(path);

      await expect(page.locator('head title')).toHaveCount(1);
      await expect(page).toHaveTitle(title);
      await expect(meta(page, 'name="description"')).toHaveCount(1);
      const served = await meta(page, 'name="description"').getAttribute(
        'content',
      );
      expect(served).toBe(description);
      expect(served?.length).toBeGreaterThanOrEqual(50);
      expect(served?.length).toBeLessThanOrEqual(160);

      const canonical = page.locator('head link[rel="canonical"]');
      await expect(canonical).toHaveCount(1);
      await expect(canonical).toHaveAttribute(
        'href',
        `${siteConfig.siteUrl}${path}`,
      );

      expect(await alternates(page)).toEqual({
        en: `${siteConfig.siteUrl}/en${rest}`,
        es: `${siteConfig.siteUrl}/es${rest}`,
        'x-default': `${siteConfig.siteUrl}/en${rest}`,
      });
    });

    // The layout owns these. A page that set its own preview object would
    // drop them, so every page is checked, not just the homepage.
    test(`${path} keeps the site name and language from the layout`, async ({
      page,
    }) => {
      await page.goto(path);

      await expect(meta(page, 'property="og:site_name"')).toHaveAttribute(
        'content',
        messages[locale].Hero.name,
      );
      await expect(meta(page, 'property="og:locale"')).toHaveAttribute(
        'content',
        locale === 'es' ? 'es_CO' : 'en_US',
      );
    });

    test(`${path} lists the same alternates as its counterpart`, async ({
      page,
    }) => {
      const other = `/${locale === 'en' ? 'es' : 'en'}${rest}`;
      expect(pages).toContain(other);

      await page.goto(path);
      const own = await alternates(page);
      await page.goto(other);

      expect(await alternates(page)).toEqual(own);
    });

    test(`${path} still asks search engines to stay away while the site is not launched`, async ({
      page,
    }) => {
      test.skip(siteConfig.launched, 'only applies before launch');
      await page.goto(path);
      await expect(meta(page, 'name="robots"')).toHaveAttribute(
        'content',
        /noindex/,
      );
    });
  }
});

test.describe('sitemap and robots', () => {
  test('the sitemap is served without a redirect and lists exactly the pages', async ({
    request,
  }) => {
    const response = await request.get('/sitemap.xml', { maxRedirects: 0 });

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('xml');
    const xml = await response.text();
    const locs = [...xml.matchAll(/<loc>([^<]+)<[/]loc>/g)].map(
      (match) => match[1],
    );

    expect(locs).toEqual(pages.map((page) => `${siteConfig.siteUrl}${page}`));
    // Each entry names the English, Spanish and default versions.
    expect(xml.match(/hreflang="x-default"/g)).toHaveLength(pages.length);
    expect(xml.match(/hreflang="en"/g)).toHaveLength(pages.length);
    expect(xml.match(/hreflang="es"/g)).toHaveLength(pages.length);
  });

  test('robots.txt is served without a redirect, lets crawlers in and names the sitemap once', async ({
    request,
  }) => {
    const response = await request.get('/robots.txt', { maxRedirects: 0 });

    expect(response.status()).toBe(200);
    const text = await response.text();
    const sitemaps = text.match(/^sitemap:.*$/gim);

    expect(sitemaps).toEqual([`Sitemap: ${siteConfig.siteUrl}/sitemap.xml`]);
    expect(text).not.toMatch(/^disallow: *[/] *$/im);
  });

  test('both are prerendered at build time', () => {
    const manifest = JSON.parse(
      readFileSync(
        join(
          dirname(test.info().config.configFile ?? process.cwd()),
          '.next',
          'prerender-manifest.json',
        ),
        'utf8',
      ),
    ) as { routes: Record<string, unknown> };

    expect(Object.keys(manifest.routes)).toEqual(
      expect.arrayContaining(['/sitemap.xml', '/robots.txt']),
    );
  });
});

test.describe('structured data', () => {
  for (const path of ['/en', '/es']) {
    test(`${path} carries one Person description with no contact detail`, async ({
      page,
    }) => {
      const { locale } = split(path);
      await page.goto(path);

      const scripts = page.locator('script[type="application/ld+json"]');
      await expect(scripts).toHaveCount(1);
      const raw = (await scripts.textContent()) ?? '';
      const data = JSON.parse(raw) as Record<string, unknown>;

      expect(raw).not.toContain('<');
      expect(data['@type']).toBe('Person');
      expect(data.name).toBe(messages[locale].Hero.name);
      expect(data.jobTitle).toBe(messages[locale].Metadata.jobTitle);
      expect(data.url).toBe(`${siteConfig.siteUrl}${path}`);
      expect(data.sameAs).toEqual([
        siteConfig.social.github,
        siteConfig.social.linkedin,
      ]);
      expect(data.address).toEqual({
        '@type': 'PostalAddress',
        addressLocality: siteConfig.location.locality,
        addressCountry: siteConfig.location.country,
      });
      for (const key of ['email', 'telephone', 'streetAddress']) {
        expect(JSON.stringify(data)).not.toContain(`"${key}"`);
      }
    });
  }
});

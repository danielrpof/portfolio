import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import en from '../src/messages/en.json';
import es from '../src/messages/es.json';
import { sections } from '../src/lib/sections';

const messages = { en, es };
const locales = ['en', 'es'] as const;
const fallback = `#${sections[5].id}`;

// The build inlines these two parts. CI sets made-up values in the workflow
// env; a local run without them skips the checks that need them.
const user = process.env.NEXT_PUBLIC_EMAIL_USER ?? '';
const domain = process.env.NEXT_PUBLIC_EMAIL_DOMAIN ?? '';
const haveParts = user !== '' && domain !== '';
const skipWithoutParts = !haveParts && !process.env.CI;
const skipReason =
  'set NEXT_PUBLIC_EMAIL_USER and NEXT_PUBLIC_EMAIL_DOMAIN for the build and the test run';

// The joined forms are built at run time; neither may appear in a built file.
const joined = () => user + '@' + domain;

function walk(dir: string, keep: (file: string) => boolean): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full, keep);
    return keep(full) ? [full] : [];
  });
}

test.describe('built output', () => {
  test.skip(skipWithoutParts, skipReason);

  test('never holds the joined address, but holds each part', () => {
    expect(haveParts, 'CI must build with both made-up parts').toBe(true);

    const root = path.join(
      path.dirname(test.info().config.configFile ?? process.cwd()),
      '.next',
    );
    const staticFiles = walk(path.join(root, 'static'), () => true);
    const pageFiles = walk(path.join(root, 'server', 'app'), (file) =>
      /\.(html|rsc)$/.test(file),
    );
    expect(staticFiles.length).toBeGreaterThan(0);
    expect(pageFiles.some((file) => file.endsWith('.html'))).toBe(true);
    expect(pageFiles.some((file) => file.endsWith('.rsc'))).toBe(true);

    const address = joined();
    const leaks: string[] = [];
    let userSeen = false;
    let domainSeen = false;
    for (const file of [...staticFiles, ...pageFiles]) {
      const text = readFileSync(file, 'latin1');
      if (text.includes(address) || text.includes('mailto:' + address)) {
        leaks.push(path.relative(root, file));
      }
      if (staticFiles.includes(file)) {
        userSeen ||= text.includes(user);
        domainSeen ||= text.includes(domain);
      }
    }
    expect(leaks, 'files holding the joined address').toEqual([]);
    expect(userSeen, 'the user part reaches a static chunk').toBe(true);
    expect(domainSeen, 'the domain part reaches a static chunk').toBe(true);
  });
});

for (const locale of locales) {
  const label = messages[locale].Hero.email;

  test.describe(`/${locale} email link`, () => {
    test(`the served HTML links Email to the contact section on /${locale}`, async ({
      page,
    }) => {
      const response = await page.request.get(`/${locale}`);
      expect(response.ok()).toBe(true);
      const html = await response.text();
      expect(html).toContain(`href="${fallback}">${label}</a>`);
      expect(html).not.toContain('mailto:');
      if (haveParts) expect(html).not.toContain(joined());
    });

    test(`the hydrated page links Email to the joined address on /${locale}`, async ({
      page,
    }) => {
      test.skip(skipWithoutParts, skipReason);
      expect(haveParts, 'CI must build with both made-up parts').toBe(true);

      await page.goto(`/${locale}`);
      const link = page
        .locator('[data-hero]')
        .getByRole('link', { name: label, exact: true });
      await expect(link).toHaveAttribute('href', 'mailto:' + joined());
      await expect(link).toHaveText(label);
    });
  });

  test.describe(`/${locale} email link with JavaScript disabled`, () => {
    test.use({ javaScriptEnabled: false });

    test(`Email stays on the contact section on /${locale}`, async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const link = page
        .locator('[data-hero]')
        .getByRole('link', { name: label, exact: true });
      await expect(link).toHaveCount(1);
      await expect(link).toHaveAttribute('href', fallback);
      await expect(link).toHaveText(label);
    });
  });
}

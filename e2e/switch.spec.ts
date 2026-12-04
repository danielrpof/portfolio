import { expect, test } from '@playwright/test';
import en from '../src/messages/en.json';

const DAY_SECONDS = 24 * 60 * 60;

test('the switch keeps path and hash, saves a one-year preference, and the preference wins at /', async ({
  page,
  context,
}) => {
  await page.goto('/en#x');

  const switchLink = page
    .getByRole('navigation', { name: en.LocaleSwitch.label })
    .getByRole('link', { name: en.LocaleSwitch.es });
  // The hash is added to the link on the client, so this also waits for hydration.
  await expect(switchLink).toHaveAttribute('href', /#x$/);

  const clickedAt = Date.now() / 1000;
  await switchLink.click();
  await page.waitForURL((url) => /^\/es\/?$/.test(url.pathname));

  const url = new URL(page.url());
  expect(url.pathname).toMatch(/^\/es\/?$/);
  expect(url.hash).toBe('#x');

  const cookie = (await context.cookies()).find(
    (item) => item.name === 'NEXT_LOCALE',
  );
  expect(cookie?.value).toBe('es');
  expect(cookie?.expires).toBeGreaterThan(clickedAt + 364 * DAY_SECONDS);
  expect(cookie?.expires).toBeLessThan(clickedAt + 366 * DAY_SECONDS);

  // The context keeps its default English Accept-Language; the saved choice must win.
  await page.goto('/');
  expect(new URL(page.url()).pathname).toMatch(/^\/es\/?$/);
});

import { expect, test, type Locator, type Page } from '@playwright/test';
import en from '../src/messages/en.json';
import es from '../src/messages/es.json';
import { sections } from '../src/lib/sections';
import { siteConfig } from '../src/lib/site-config';

const messages = { en, es };
const locales = ['en', 'es'] as const;
const other = { en: 'es', es: 'en' } as const;

type Stop = { tag: string; name: string; href: string | null };

// Press Tab until the locator is the focused element; fail after `max` presses.
async function tabTo(page: Page, locator: Locator, max: number) {
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press('Tab');
    if (await locator.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error(`the element was not reached within ${max} Tab presses`);
}

// The global focus ring: 2px solid yellow, 3px off the element.
async function expectRing(locator: Locator) {
  await expect(locator).toHaveCSS('outline-style', 'solid');
  await expect(locator).toHaveCSS('outline-width', '2px');
  await expect(locator).toHaveCSS('outline-offset', '3px');
  await expect(locator).toHaveCSS('outline-color', 'rgb(255, 214, 10)');
}

function focusedStop(page: Page) {
  return page.evaluate<Stop>(() => {
    const el = document.activeElement;
    return {
      tag: el?.tagName ?? '',
      name: (el?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      href: el?.getAttribute('href') ?? null,
    };
  });
}

// Press a key and record the newly focused stop, checking its ring.
async function step(page: Page, key: 'Tab' | 'Shift+Tab') {
  await page.keyboard.press(key);
  const stop = await focusedStop(page);
  expect(stop.tag, 'focus left the page content').not.toBe('BODY');
  await expectRing(page.locator(':focus'));
  return stop;
}

// The expected Tab sequence, built from the messages, registry and site config.
function expectedStops(locale: (typeof locales)[number], desktop: boolean) {
  const m = messages[locale];
  const home = `/${locale}`;
  const link = (name: string, href: string): Stop => ({
    tag: 'A',
    name,
    href,
  });

  return [
    link(m.TopBar.wordmark, home),
    ...(desktop
      ? sections.map(({ id, key }) =>
          link(m.Sections[key].title, `${home}#${id}`),
        )
      : []),
    link(m.LocaleSwitch[other[locale]], `/${other[locale]}`),
    link(`${m.TopBar.cv} ${m.TopBar.cvHint}`, siteConfig.cv[locale]),
    link(m.Hero.github, siteConfig.social.github),
    link(m.Hero.linkedin, siteConfig.social.linkedin),
    ...sections.map(({ id, key }, i) =>
      link(`${i + 1}${m.Sections[key].title}`, `#${id}`),
    ),
  ];
}

// Hrefs on the locale switch may carry a hash added on the client; compare the
// path part only for that one stop.
function normalise(stop: Stop, locale: (typeof locales)[number]): Stop {
  return stop.href?.startsWith(`/${other[locale]}`)
    ? { ...stop, href: `/${other[locale]}` }
    : stop;
}

async function walk(
  page: Page,
  locale: (typeof locales)[number],
  desktop: boolean,
) {
  const expected = expectedStops(locale, desktop);
  const forward: Stop[] = [];
  for (let i = 0; i < expected.length; i += 1) {
    forward.push(normalise(await step(page, 'Tab'), locale));
  }
  expect(forward).toEqual(expected);
  expect(forward.some((stop) => stop.tag === 'H2')).toBe(false);

  const backward: Stop[] = [];
  for (let i = 0; i < expected.length - 1; i += 1) {
    backward.push(normalise(await step(page, 'Shift+Tab'), locale));
  }
  expect(backward).toEqual(expected.slice(0, -1).reverse());
  return expected.length;
}

for (const locale of locales) {
  test.describe(`/${locale} keyboard`, () => {
    const m = messages[locale];
    const languageNav = (page: Page) =>
      page.getByRole('navigation', { name: m.LocaleSwitch.label });

    for (const width of [1280, 320]) {
      test(`the other-locale link shows the ring and the pill is 44px high at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({
          width,
          height: width === 1280 ? 800 : 568,
        });
        await page.goto(`/${locale}`);

        const box = await languageNav(page).boundingBox();
        expect(box?.height).toBe(44);

        const link = languageNav(page).getByRole('link', {
          name: m.LocaleSwitch[other[locale]],
        });
        await tabTo(page, link, 30);
        await expectRing(link);
      });
    }

    test('Tab visits every stop in order at 1280px, Shift+Tab reverses it, and the ring shows on each', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`/${locale}`);
      // 1 wordmark + 6 section links + other locale + CV + 2 profiles + 6 tracklist.
      expect(await walk(page, locale, true)).toBe(17);
    });

    test('Tab visits the phone stops in order at 390px and never the hidden section links', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/${locale}`);
      // 1 wordmark + other locale + CV + 2 profiles + 6 tracklist.
      expect(await walk(page, locale, false)).toBe(11);
    });

    test('after the last Tracklist link focus reaches the footer link or leaves the content', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`/${locale}`);
      const last = page
        .getByRole('navigation', { name: m.Tracklist.label })
        .getByRole('link')
        .last();
      await tabTo(page, last, 30);

      await page.keyboard.press('Tab');
      const inFooter = await page.evaluate(
        () => !!document.activeElement?.closest('footer'),
      );
      const stop = await focusedStop(page);
      // The local build has no footer link; the deploy builds do.
      if (inFooter) {
        expect(stop.tag).toBe('A');
        await expectRing(page.locator(':focus'));
      } else {
        expect(stop.href).not.toBe(`#${sections[sections.length - 1].id}`);
        expect(stop.tag).not.toBe('H2');
      }
    });
  });
}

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
    link(m.TopBar.skipToContent, '#main'),
    link(m.TopBar.wordmark, home),
    ...(desktop
      ? sections.map(({ id, key }) =>
          link(m.Sections[key].title, `${home}#${id}`),
        )
      : []),
    link(m.LocaleSwitch[other[locale]], `/${other[locale]}`),
    link(`${m.TopBar.cv} ${m.TopBar.cvHint}`, siteConfig.cv[locale]),
    link(`${m.Hero.viewCv} ${m.TopBar.cvHint}`, siteConfig.cv[locale]),
    link(m.Hero.seeDropTracker, `#${sections[0].id}`),
    link(m.Hero.github, siteConfig.social.github),
    link(m.Hero.linkedin, siteConfig.social.linkedin),
    link(m.Hero.email, 'email'),
    ...sections.map(({ id, key }, i) =>
      link(`${i + 1}${m.Sections[key].title}`, `#${id}`),
    ),
  ];
}

// Hrefs on the locale switch may carry a hash added on the client; compare the
// path part only for that one stop. The hero's Email link points at the contact
// section or, once the build has the address parts, at a mailto: link; either
// counts as the Email stop. The Tracklist's contact link has a different name,
// so it keeps its own href.
function normalise(stop: Stop, locale: (typeof locales)[number]): Stop {
  if (stop.href?.startsWith(`/${other[locale]}`)) {
    return { ...stop, href: `/${other[locale]}` };
  }
  if (
    stop.name === messages[locale].Hero.email &&
    (stop.href === '#contact' || stop.href?.startsWith('mailto:'))
  ) {
    return { ...stop, href: 'email' };
  }
  return stop;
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
      // Skip link + wordmark + 6 section links + other locale + CV + the hero's
      // View CV, See drop-tracker, GitHub, LinkedIn and Email + 6 tracklist.
      expect(await walk(page, locale, true)).toBe(21);
    });

    test('Tab visits the phone stops in order at 390px and never the hidden section links', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/${locale}`);
      // Skip link + wordmark + other locale + CV + the hero's View CV, See
      // drop-tracker, GitHub, LinkedIn and Email + 6 tracklist.
      expect(await walk(page, locale, false)).toBe(15);
    });

    test('the skip link is the first stop, appears on focus, and moves the next Tab into main', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`/${locale}`);
      const skip = page.getByRole('link', { name: m.TopBar.skipToContent });
      await page.keyboard.press('Tab');
      await expect(skip).toBeFocused();
      await expectRing(skip);
      const box = await skip.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/#main$/);
      await page.keyboard.press('Tab');
      const inMain = await page.evaluate(
        () => !!document.activeElement?.closest('main#main'),
      );
      expect(inMain).toBe(true);
      await expect(skip).not.toBeFocused();
      expect((await skip.boundingBox())?.width ?? 0).toBeLessThanOrEqual(1);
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

// The Contact section: Tab goes through the three fields, Send and the three
// Direct links, never through the honeypot, and leaves the page content after
// the last link.
for (const locale of locales) {
  const m = messages[locale];
  const c = m.Contact;

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    test.describe(`/${locale} keyboard through the contact form at ${viewport.width}px`, () => {
      test.use({ viewport });

      // A stop named by what a visitor would call it: the id of a field, the
      // label of a button, or the target of a link.
      const contactStop = (page: Page) =>
        page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el) return '';
          if (el.tagName === 'A') {
            const href = el.getAttribute('href') ?? '';
            return href === '#contact' || href.startsWith('mailto:')
              ? 'email'
              : href;
          }
          if (el.tagName === 'BUTTON') {
            return `button:${(el.textContent ?? '').trim()}`;
          }
          return el.id;
        });

      const expected = [
        'contact-name',
        'contact-email',
        'contact-message',
        `button:${c.send}`,
        'email',
        siteConfig.social.linkedin,
        siteConfig.social.github,
      ];

      test('Tab visits each field, Send and the Direct links with the ring, and Shift+Tab reverses it', async ({
        page,
      }) => {
        await page.goto(`/${locale}`);
        await page.evaluate(() => {
          const top =
            document.getElementById('contact')!.getBoundingClientRect().top +
            window.scrollY;
          window.scrollTo({
            top: top - window.innerHeight * 0.45 + 2,
            behavior: 'instant',
          });
        });
        await expect(
          page.getByRole('button', {
            name: new RegExp(`^${m.NowViewing.prefix}`),
          }),
        ).toBeVisible();
        await page.locator('#contact-title').focus();

        const forward: string[] = [];
        for (let i = 0; i < expected.length; i += 1) {
          await step(page, 'Tab');
          forward.push(await contactStop(page));
        }
        expect(forward).toEqual(expected);

        // The honeypot is never a stop, in either direction.
        expect(forward).not.toContain('contact-ref-code');

        // One more Tab leaves the page content: the footer link where there is
        // one, otherwise the Now viewing bar.
        await page.keyboard.press('Tab');
        const leftContent = await page.evaluate(() => {
          const el = document.activeElement;
          return {
            where: el?.closest('footer')
              ? 'footer'
              : el?.closest('[data-nowbar]')
                ? 'bar'
                : 'content',
            name: el?.getAttribute('name') ?? '',
          };
        });
        expect(['footer', 'bar']).toContain(leftContent.where);
        expect(leftContent.name).not.toBe('ref_code');
        await expectRing(page.locator(':focus'));

        // Back from the last link to the first field.
        await page.keyboard.press('Shift+Tab');
        const backward: string[] = [await contactStop(page)];
        for (let i = 0; i < expected.length - 1; i += 1) {
          await step(page, 'Shift+Tab');
          backward.push(await contactStop(page));
        }
        expect(backward).toEqual([...expected].reverse());
        expect(backward).not.toContain('contact-ref-code');
      });
    });
  }
}

// The Now viewing bar: hidden over the Hero, then the last Tab stop on the page.
for (const locale of locales) {
  test.describe(`/${locale} keyboard with the Now viewing bar`, () => {
    const m = messages[locale];
    const insideBar = (page: Page) =>
      page.evaluate(() => !!document.activeElement?.closest('[data-nowbar]'));
    const barButton = (page: Page) =>
      page.getByRole('button', {
        name: new RegExp(`^${m.NowViewing.prefix}`),
      });

    test.use({ viewport: { width: 1280, height: 800 } });

    test('a full Tab walk over the Hero never reaches the bar', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      for (let i = 0; i < 25; i += 1) {
        await page.keyboard.press('Tab');
        expect(await insideBar(page), `stop ${i + 1}`).toBe(false);
      }
    });

    // Focusing a Tracklist link scrolls the page back to the Hero, which hides
    // the bar, so a keyboard user reaches it from content further down. The
    // last focusable element in the page content is the starting point for
    // sequential focus: the next Tab leaves the content, whatever links the
    // sections gain. It is focused without scrolling, so the bar's current row
    // stays on the section that was scrolled to.
    async function startAfter(page: Page, id: (typeof sections)[number]['id']) {
      await page.evaluate((target) => {
        const top = document
          .getElementById(target)!
          .getBoundingClientRect().top;
        window.scrollTo({
          top: top + window.scrollY - window.innerHeight * 0.45 + 2,
          behavior: 'instant',
        });
      }, id);
      await expect(barButton(page)).toBeVisible();
      await page.evaluate(() => {
        const focusable = document.querySelectorAll<HTMLElement>(
          'main a[href], main button, main summary, main video[controls], main [tabindex]:not([tabindex="-1"])',
        );
        focusable[focusable.length - 1].focus({ preventScroll: true });
      });
    }

    test('the bar button is the last stop after the page content, shows the ring, and its closed list is skipped', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await startAfter(page, sections[0].id);
      const control = barButton(page);

      await page.keyboard.press('Tab');
      // The footer link exists only on deploy builds.
      if (
        await page.evaluate(() => !!document.activeElement?.closest('footer'))
      ) {
        await page.keyboard.press('Tab');
      }
      await expect(control).toBeFocused();
      await expectRing(control);

      await page.keyboard.press('Tab');
      expect(
        await page.evaluate(
          () => !!document.activeElement?.closest('[data-nowbar] ol'),
        ),
      ).toBe(false);
    });

    test('Enter opens the list on the current row, Tab walks the rows, and leaving closes it', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await startAfter(page, sections[0].id);
      const control = barButton(page);
      await page.keyboard.press('Tab');
      if (
        await page.evaluate(() => !!document.activeElement?.closest('footer'))
      ) {
        await page.keyboard.press('Tab');
      }
      await expect(control).toBeFocused();

      await page.keyboard.press('Enter');
      await expect(control).toHaveAttribute('aria-expanded', 'true');
      const rows = page.locator('[data-nowbar] ol a');
      await expect(rows.nth(0)).toBeFocused();
      await expect(rows.nth(0)).toHaveAttribute('aria-current', 'location');

      for (let i = 1; i < sections.length; i += 1) {
        await page.keyboard.press('Tab');
        await expect(rows.nth(i)).toBeFocused();
        await expectRing(rows.nth(i));
      }

      await page.keyboard.press('Tab');
      await expect(control).toHaveAttribute('aria-expanded', 'false');
      await expect(control).not.toBeFocused();
      expect(await insideBar(page)).toBe(false);
    });
  });
}

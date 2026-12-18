import { expect, test, type Page } from '@playwright/test';
import en from '../src/messages/en.json';
import es from '../src/messages/es.json';
import { sections } from '../src/lib/sections';
import { siteConfig } from '../src/lib/site-config';
import { needleDropAtDcl, settleNeedleDrop } from './needle-drop-helpers';

const messages = { en, es };
const locales = ['en', 'es'] as const;
const widths = [
  [320, 568],
  [390, 844],
  [860, 900],
  [1440, 900],
] as const;

// The settled pitch has no transform: computed `none`, or the identity matrix.
const IDENTITY = /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/;

// Opens the page and waits for the needle drop to end, so geometry checks
// measure the hero at rest rather than mid-animation.
async function open(page: Page, locale: string, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto(`/${locale}`);
  await settleNeedleDrop(page);
}

for (const locale of locales) {
  test.describe(`/${locale} hero`, () => {
    const m = messages[locale];

    test(`the h1 is the name, with numbered letters in the server HTML on /${locale}`, async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const h1 = page.getByRole('heading', { level: 1 });
      await expect(h1).toHaveCount(1);
      await expect(h1).toHaveAccessibleName(m.Hero.name);
      await expect(h1).toHaveAttribute('translate', 'no');

      const letters = h1.locator('[data-hero-letters]');
      await expect(letters).toHaveAttribute('aria-hidden', 'true');
      await expect(letters.locator(':scope > span')).toHaveCount(2);
      await expect(letters.locator(':scope > span > span')).toHaveCount(14);

      const indices = await letters
        .locator(':scope > span > span')
        .evaluateAll((spans) =>
          spans.map((s) => (s as HTMLElement).style.getPropertyValue('--i')),
        );
      expect(indices.map(Number)).toEqual(
        Array.from({ length: 14 }, (_, i) => i),
      );

      const html = await (await page.request.get(`/${locale}`)).text();
      expect(html).toContain('--i:0');
      expect(html).toContain('--i:13');

      const hero = page.locator('[data-hero]');
      await expect(
        hero.locator('div[aria-label], span[aria-label]'),
      ).toHaveCount(0);

      const headline = hero.locator('[data-hero-headline]');
      expect(await headline.evaluate((el) => el.tagName)).toBe('P');
      await expect(headline).toHaveText(m.Hero.headline);
      await expect(hero.locator('[data-hero-lede]')).toHaveText(m.Hero.lede);
    });

    test(`the hero reads name, headline, lede, profile links, Tracklist on /${locale}`, async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await settleNeedleDrop(page);
      const inOrder = await page.evaluate((navLabel) => {
        const hero = document.querySelector('[data-hero]');
        const nodes = [
          hero?.querySelector('h1'),
          hero?.querySelector('[data-hero-headline]'),
          hero?.querySelector('[data-hero-lede]'),
          hero?.querySelector('[data-hero-ctas] a'),
          hero?.querySelector(`nav[aria-label="${navLabel}"]`),
        ];
        if (nodes.some((n) => !n)) return null;
        return nodes
          .slice(1)
          .map(
            (n, i) =>
              (nodes[i]!.compareDocumentPosition(n!) &
                Node.DOCUMENT_POSITION_FOLLOWING) !==
              0,
          );
      }, m.Tracklist.label);
      expect(inOrder).toEqual([true, true, true, true]);
    });

    for (const [width, height] of widths) {
      test(`the name fits the cover at ${width}x${height} on /${locale}`, async ({
        page,
      }) => {
        await open(page, locale, width, height);
        const fit = await page.evaluate(() => {
          const cover = document.querySelector('[data-hero-cover]')!;
          const h1 = cover.querySelector('h1')!;
          const style = getComputedStyle(cover);
          const box = cover.getBoundingClientRect();
          const left = box.left + parseFloat(style.paddingLeft);
          const right = box.right - parseFloat(style.paddingRight);
          const words = [
            ...h1.querySelectorAll('[data-hero-letters] > span'),
          ].map((word) => {
            const letters = [...word.children];
            return {
              left: letters[0].getBoundingClientRect().left,
              right: letters.at(-1)!.getBoundingClientRect().right,
            };
          });
          return {
            fontSize: parseFloat(getComputedStyle(h1).fontSize),
            left,
            right,
            words,
            scrollWidth: h1.scrollWidth,
            clientWidth: h1.clientWidth,
          };
        });
        expect(fit.fontSize).toBeGreaterThanOrEqual(32);
        expect(fit.words).toHaveLength(2);
        for (const word of fit.words) {
          expect(word.left).toBeGreaterThanOrEqual(fit.left - 0.5);
          expect(word.right).toBeLessThanOrEqual(fit.right + 0.5);
        }
        expect(fit.scrollWidth).toBeLessThanOrEqual(fit.clientWidth);
      });

      test(`nothing scrolls sideways and the Tracklist wraps at ${width}x${height} on /${locale}`, async ({
        page,
      }) => {
        await open(page, locale, width, height);
        const overflow = await page.evaluate((navLabel) => {
          const root = document.documentElement;
          const nav = document.querySelector(
            `[data-hero] nav[aria-label="${navLabel}"]`,
          )!;
          const list = nav.querySelector('ol, ul')!;
          const ellipsis = [...nav.querySelectorAll('a, a *')].filter(
            (el) => getComputedStyle(el).textOverflow === 'ellipsis',
          ).length;
          return {
            page: root.scrollWidth - root.clientWidth,
            list: list.scrollWidth - list.clientWidth,
            links: nav.querySelectorAll('a').length,
            ellipsis,
          };
        }, m.Tracklist.label);
        expect(overflow.page).toBeLessThanOrEqual(0);
        expect(overflow.list).toBeLessThanOrEqual(0);
        expect(overflow.links).toBe(6);
        expect(overflow.ellipsis).toBe(0);
      });
    }

    for (const [width, height] of [
      [390, 844],
      [1440, 900],
    ] as const) {
      test(`the headline is the largest paint at ${width}x${height} on /${locale}`, async ({
        page,
      }) => {
        // Measured while the needle drop plays: the probe proves the drop was
        // on from the first paint, so this guard cannot pass on a hero at rest.
        const readAtDcl = await needleDropAtDcl(page);
        await page.setViewportSize({ width, height });
        await page.goto(`/${locale}`);
        expect(await readAtDcl()).toBe(true);
        const lcpIsHeadline = await page.evaluate(
          () =>
            new Promise<boolean>((resolve) => {
              const seen: Element[] = [];
              new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) {
                  const el = (
                    entry as PerformanceEntry & { element: Element | null }
                  ).element;
                  if (el) seen.push(el);
                }
              }).observe({ type: 'largest-contentful-paint', buffered: true });
              setTimeout(
                () =>
                  resolve(
                    seen.at(-1)?.hasAttribute('data-hero-headline') ?? false,
                  ),
                1000,
              );
            }),
        );
        expect(lcpIsHeadline).toBe(true);
        for (const hook of ['[data-hero-headline]', '[data-hero-lede]']) {
          const el = page.locator(hook);
          await expect(el).toHaveCSS('opacity', '1');
          await expect(el).toHaveCSS('transform', IDENTITY);
        }
      });
    }
  });
}

test.describe('/en cover art', () => {
  for (const [width, height] of widths) {
    test(`the stripes and the record stay clear of the text at ${width}x${height}`, async ({
      page,
    }) => {
      await open(page, 'en', width, height);
      const boxes = await page.evaluate(() => {
        const rect = (selector: string) =>
          document.querySelector(selector)!.getBoundingClientRect();
        return {
          stripe: rect('[data-hero-stripes] > i:last-child').bottom,
          letters: rect('[data-hero-letters]').top,
          record: rect('[data-hero-record]').right,
          headline: rect('[data-hero-headline]').left,
        };
      });
      expect(boxes.stripe).toBeLessThanOrEqual(boxes.letters);
      if (width >= 860) expect(boxes.record).toBeLessThan(boxes.headline);
    });
  }

  test('the split surname keeps its natural spacing at 1440x900', async ({
    page,
  }) => {
    await open(page, 'en', 1440, 900);
    const widthsPx = await page.evaluate(() => {
      const h1 = document.querySelector('[data-hero] h1')!;
      const word = h1.querySelectorAll('[data-hero-letters] > span')[1];
      const letters = [...word.children].map((l) => l.getBoundingClientRect());
      const split =
        Math.max(...letters.map((r) => r.right)) -
        Math.min(...letters.map((r) => r.left));

      const probe = document.createElement('span');
      probe.style.cssText =
        'position: absolute; visibility: hidden; white-space: nowrap';
      probe.textContent = word.textContent;
      h1.append(probe);
      const whole = probe.getBoundingClientRect().width;
      probe.remove();
      return { split, whole };
    });
    // Per-letter inline-blocks lose kerning pairs. About 1.5px on Windows,
    // about 2px on CI's Linux Chromium at the 58px desktop size. 2.5px is
    // still well under a visible change (owner decision).
    expect(Math.abs(widthsPx.split - widthsPx.whole)).toBeLessThanOrEqual(2.5);
  });
});

for (const locale of locales) {
  test.describe(`/${locale} calls to action`, () => {
    const m = messages[locale];
    const ctas = (page: Page) => page.locator('[data-hero-ctas]');
    const heroLinks = (page: Page) => [
      ctas(page).getByRole('link', { name: m.Hero.viewCv }),
      ctas(page).getByRole('link', { name: m.Hero.seeDropTracker }),
      ctas(page).getByRole('link', { name: m.Hero.github, exact: true }),
      ctas(page).getByRole('link', { name: m.Hero.linkedin, exact: true }),
      ctas(page).getByRole('link', { name: m.Hero.email, exact: true }),
    ];

    test(`View CV opens the CV in a new tab and See drop-tracker jumps to the section on /${locale}`, async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const [viewCv, seeDropTracker] = heroLinks(page);

      await expect(viewCv).toHaveAttribute('href', siteConfig.cv[locale]);
      await expect(viewCv).toHaveAttribute('target', '_blank');
      await expect(viewCv).toHaveAttribute('rel', 'noopener');
      await expect(viewCv).toHaveAccessibleName(
        `${m.Hero.viewCv} ${m.TopBar.cvHint}`,
      );

      await expect(seeDropTracker).toHaveAttribute(
        'href',
        `#${sections[0].id}`,
      );
      await expect(seeDropTracker).not.toHaveAttribute('target', /.*/);

      await expect(
        ctas(page).getByRole('list', { name: m.Hero.linksLabel }),
      ).toBeVisible();
    });

    for (const [width, height] of [
      [390, 844],
      [1280, 800],
    ] as const) {
      test(`every hero link is at least 44x44px at ${width}x${height} on /${locale}`, async ({
        page,
      }) => {
        await open(page, locale, width, height);
        for (const link of heroLinks(page)) {
          await expect(link).toHaveCount(1);
          const box = await link.boundingBox();
          expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
          expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
        }
      });
    }

    test(`the profile links use the body text colour on /${locale}`, async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const [, , github] = heroLinks(page);
      const colours = await github.evaluate((link) => {
        const probe = document.createElement('span');
        probe.style.color = 'var(--text)';
        document.body.append(probe);
        const expected = getComputedStyle(probe).color;
        probe.remove();
        return { actual: getComputedStyle(link).color, expected };
      });
      expect(colours.actual).toBe(colours.expected);
    });
  });
}

test('the Spanish pills wrap onto two rows instead of overflowing at 320x568', async ({
  page,
}) => {
  await open(page, 'es', 320, 568);
  const ctas = page.locator('[data-hero-ctas]');
  const viewCv = await ctas
    .getByRole('link', { name: es.Hero.viewCv })
    .boundingBox();
  const seeDropTracker = await ctas
    .getByRole('link', { name: es.Hero.seeDropTracker })
    .boundingBox();
  expect(viewCv && seeDropTracker).toBeTruthy();
  expect(seeDropTracker!.y).toBeGreaterThanOrEqual(viewCv!.y + viewCv!.height);
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test.describe('notification', () => {
  const footers = {
    en: 'Detected 3 Dec 2026',
    es: 'Detectado el 3 dic 2026',
  } as const;
  const bodies = {
    en: 'Featured on Spit Propane — Gunna is on your watchlist',
    es: 'Aparece en Spit Propane — Gunna está en tu lista de seguimiento',
  } as const;

  for (const locale of locales) {
    const m = messages[locale];
    const card = (page: Page) =>
      page.getByRole('article', { name: m.Notification.labels.guest_feature });

    test(`the alert shows its text, hides its marker and holds nothing focusable on /${locale}`, async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const article = card(page);
      await expect(article).toHaveCount(1);
      await expect(article).toBeVisible();
      await expect(
        page.locator('[data-hero] [data-hero-notif] article'),
      ).toHaveCount(1);

      const [titleRow, body, footer] = await article
        .locator(':scope > p')
        .allTextContents();
      expect(titleRow).toContain('Spit Propane');
      expect(body).toBe(bodies[locale]);
      expect(footer).toBe(footers[locale]);
      await expect(article.locator('dd').first()).toHaveText('Offset');
      await expect(article.locator('dd').last()).toHaveText(
        m.Notification.types.guest_feature,
      );
      await expect(article.locator('time')).toHaveAttribute(
        'datetime',
        '2026-12-03',
      );

      const marker = article.locator('span', { hasText: '🎤' });
      await expect(marker).toHaveCount(1);
      await expect(marker).toHaveAttribute('aria-hidden', 'true');

      await expect(article.locator('img, picture, svg, video')).toHaveCount(0);
      await expect(
        article.locator('a, button, input, select, textarea, [tabindex]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-hero] [role="status"], [data-hero] [aria-live]'),
      ).toHaveCount(0);

      const imageCount = await article.evaluate(
        (root) =>
          [root, ...root.querySelectorAll('*')].filter(
            (el) => getComputedStyle(el).backgroundImage !== 'none',
          ).length,
      );
      expect(imageCount).toBe(0);

      const dot = page.locator('[data-hero] [data-needle-last]');
      await expect(dot).toHaveCount(1);
      await expect(dot).toHaveAttribute('aria-hidden', 'true');
      expect(await dot.evaluate((el) => !!el.closest('article'))).toBe(true);
    });

    for (const [width, height] of [
      [390, 844],
      [1440, 900],
    ] as const) {
      test(`the alert follows the Tracklist in the DOM and sits where the layout puts it at ${width}x${height} on /${locale}`, async ({
        page,
      }) => {
        await open(page, locale, width, height);
        await expect(card(page)).toBeVisible();
        const layout = await page.evaluate(
          ({ navLabel, cardLabel }) => {
            const hero = document.querySelector('[data-hero]')!;
            const nav = hero.querySelector(`nav[aria-label="${navLabel}"]`)!;
            const article = hero.querySelector(
              `article[aria-label="${cardLabel}"]`,
            )!;
            const headline = hero.querySelector('[data-hero-headline]')!;
            const n = nav.getBoundingClientRect();
            const a = article.getBoundingClientRect();
            return {
              navFirst:
                (nav.compareDocumentPosition(article) &
                  Node.DOCUMENT_POSITION_FOLLOWING) !==
                0,
              navTop: Math.round(n.top),
              navBottom: Math.round(n.bottom),
              cardTop: Math.round(a.top),
              cardLeft: a.left,
              headlineLeft: headline.getBoundingClientRect().left,
            };
          },
          {
            navLabel: m.Tracklist.label,
            cardLabel: m.Notification.labels.guest_feature,
          },
        );

        expect(layout.navFirst).toBe(true);
        if (width < 860) {
          expect(layout.navBottom).toBeLessThanOrEqual(layout.cardTop);
        } else {
          expect(layout.cardTop).toBeLessThan(layout.navTop);
          expect(
            Math.abs(layout.cardLeft - layout.headlineLeft),
          ).toBeLessThanOrEqual(1);
        }
      });

      test(`a 256-character title and a 1024-character body stay inside the card at ${width}x${height} on /${locale}`, async ({
        page,
      }) => {
        await open(page, locale, width, height);
        await expect(card(page)).toBeVisible();
        await page.evaluate(() => document.fonts.ready.then(() => true));
        // Test-only text: written and measured in one synchronous step.
        const result = await page.evaluate((cardLabel) => {
          const article = document.querySelector<HTMLElement>(
            `[data-hero] article[aria-label="${cardLabel}"]`,
          )!;
          const [titleRow, body] = article.querySelectorAll(':scope > p');
          titleRow.querySelector('[translate="no"]')!.textContent = 'W'.repeat(
            256,
          );
          const run = 'M'.repeat(300);
          body.textContent = `${run} ${'drop '.repeat(84)}${run}`
            .slice(0, 1024)
            .padEnd(1024, 'x');
          const root = document.documentElement;
          return {
            titleLength:
              titleRow.querySelector('[translate="no"]')!.textContent!.length,
            bodyLength: body.textContent.length,
            card: article.scrollWidth - article.clientWidth,
            page: root.scrollWidth - root.clientWidth,
            width: article.getBoundingClientRect().width,
            maxWidth: parseFloat(getComputedStyle(article).maxWidth),
          };
        }, m.Notification.labels.guest_feature);

        expect(result.titleLength).toBe(256);
        expect(result.bodyLength).toBe(1024);
        expect(result.card).toBeLessThanOrEqual(0);
        expect(result.page).toBeLessThanOrEqual(0);
        expect(result.width).toBeLessThanOrEqual(result.maxWidth + 0.5);
      });
    }
  }

  test('a Spanish release date field and body wrap inside the card at 320x568', async ({
    page,
  }) => {
    await open(page, 'es', 320, 568);
    const label = es.Notification.labels.guest_feature;
    await expect(page.getByRole('article', { name: label })).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    // Test-only field group, added before Type as the component orders it.
    const result = await page.evaluate(
      ({ cardLabel, term }) => {
        const article = document.querySelector<HTMLElement>(
          `[data-hero] article[aria-label="${cardLabel}"]`,
        )!;
        const list = article.querySelector('dl')!;
        const group = document.createElement('div');
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        const time = document.createElement('time');
        dt.textContent = term;
        time.dateTime = '2026-11-13';
        time.textContent = '13 nov 2026';
        dd.append(time);
        group.append(dt, dd);
        list.insertBefore(group, list.lastElementChild);

        const box = article.getBoundingClientRect();
        const style = getComputedStyle(article);
        const right = box.right - parseFloat(style.paddingRight);
        const body = article.querySelectorAll(':scope > p')[1];
        const root = document.documentElement;
        return {
          card: article.scrollWidth - article.clientWidth,
          page: root.scrollWidth - root.clientWidth,
          list: list.scrollWidth - list.clientWidth,
          termRight: dt.getBoundingClientRect().right,
          bodyRight: body.getBoundingClientRect().right,
          right,
        };
      },
      { cardLabel: label, term: es.Notification.releaseDate },
    );

    expect(result.card).toBeLessThanOrEqual(0);
    expect(result.page).toBeLessThanOrEqual(0);
    expect(result.list).toBeLessThanOrEqual(0);
    expect(result.termRight).toBeLessThanOrEqual(result.right + 0.5);
    expect(result.bodyRight).toBeLessThanOrEqual(result.right + 0.5);
  });
});

// Every check here acts while the needle drop is still running, and records
// whether data-needle-drop was on <html> at the very moment it acted.
test.describe('interaction during the needle drop', () => {
  test.use({ reducedMotion: 'no-preference' });

  type Probe = { dropAtClick?: boolean };
  const readProbe = (page: Page) =>
    page.evaluate(() => (window as unknown as { __probe: Probe }).__probe);

  // Notes, at each click, whether the drop was running.
  const armClickProbe = (page: Page) =>
    page.addInitScript(() => {
      const w = window as unknown as { __probe: Probe };
      w.__probe = {};
      document.addEventListener(
        'click',
        () => {
          w.__probe.dropAtClick =
            document.documentElement.hasAttribute('data-needle-drop');
        },
        true,
      );
    });

  for (const locale of locales) {
    const m = messages[locale];
    const ctas = (page: Page) => page.locator('[data-hero-ctas]');

    test(`See drop-tracker works mid-drop on /${locale}`, async ({ page }) => {
      await armClickProbe(page);
      await page.goto(`/${locale}`);
      await ctas(page)
        .getByRole('link', { name: m.Hero.seeDropTracker })
        .click();
      expect((await readProbe(page)).dropAtClick).toBe(true);
      await expect(page).toHaveURL(new RegExp(`#${sections[0].id}$`));
    });

    test(`View CV opens the PDF in a new page mid-drop on /${locale}`, async ({
      page,
    }) => {
      await armClickProbe(page);
      await page.goto(`/${locale}`);
      const cvPath = siteConfig.cv[locale];
      // The test browser hands a PDF to its download handler, so the new
      // page's own URL stays empty. Its first navigation is the evidence: a
      // navigation request for the CV, sent for the page this click opened.
      const [cv, request] = await Promise.all([
        page.context().waitForEvent('page'),
        page
          .context()
          .waitForEvent(
            'request',
            (r) =>
              r.isNavigationRequest() && new URL(r.url()).pathname === cvPath,
          ),
        ctas(page).getByRole('link', { name: m.Hero.viewCv }).click(),
      ]);
      expect((await readProbe(page)).dropAtClick).toBe(true);
      expect(await cv.opener()).toBe(page);
      expect(new URL(request.url()).pathname).toBe(cvPath);
      const response = await request.response();
      expect(response?.status()).toBe(200);
      expect(response?.headers()['content-type']).toContain('application/pdf');
    });

    test(`nothing covers the calls to action mid-drop on /${locale}`, async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const names = [
        m.Hero.viewCv,
        m.Hero.seeDropTracker,
        m.Hero.github,
        m.Hero.linkedin,
        m.Hero.email,
      ];
      // One synchronous step, so the drop state read here is the state the
      // hit tests ran in.
      const result = await page.evaluate((labels) => {
        const hero = document.querySelector('[data-hero]')!;
        const links = [...hero.querySelectorAll('[data-hero-ctas] a')];
        const hits = labels.map((label) => {
          const link = links.find((a) =>
            (a.textContent ?? '').replace(/\s+/g, ' ').trim().startsWith(label),
          );
          if (!link) return { label, found: false, clear: false };
          link.scrollIntoView({ behavior: 'instant', block: 'center' });
          const box = link.getBoundingClientRect();
          const top = document.elementFromPoint(
            box.left + box.width / 2,
            box.top + box.height / 2,
          );
          return { label, found: true, clear: !!top && link.contains(top) };
        });
        const blocked = [hero, ...hero.querySelectorAll('*')]
          .filter((el) => getComputedStyle(el).pointerEvents === 'none')
          .map((el) => el.outerHTML.slice(0, 80));
        return {
          dropOn: document.documentElement.hasAttribute('data-needle-drop'),
          hits,
          blocked,
        };
      }, names);

      expect(result.dropOn).toBe(true);
      for (const hit of result.hits) {
        expect(hit, hit.label).toEqual({
          label: hit.label,
          found: true,
          clear: true,
        });
      }
      expect(result.blocked).toEqual([]);
    });

    test(`Tab order is unchanged during the drop on /${locale}`, async ({
      page,
    }) => {
      // Records each newly focused element and whether the drop was running.
      await page.addInitScript(() => {
        const w = window as unknown as {
          __stops: { name: string; href: string | null; dropOn: boolean }[];
        };
        w.__stops = [];
        document.addEventListener('focusin', (event) => {
          const el = event.target as Element;
          w.__stops.push({
            name: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
            href: el.getAttribute('href'),
            dropOn: document.documentElement.hasAttribute('data-needle-drop'),
          });
        });
      });
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`/${locale}`);
      // Focus only once the page has hydrated: a focus() before that can land
      // without a focusin being reported, which drops the first stop.
      await expect(page.locator('html')).toHaveAttribute(
        'data-motion-ready',
        '',
      );

      await page
        .getByRole('link', {
          name: `${m.TopBar.cv} ${m.TopBar.cvHint}`,
          exact: true,
        })
        .focus();
      await expect
        .poll(() =>
          page.evaluate(
            () => (window as unknown as { __stops: unknown[] }).__stops.length,
          ),
        )
        .toBe(1);
      for (let i = 0; i < 11; i += 1) await page.keyboard.press('Tab');

      const stops = await page.evaluate(
        () =>
          (
            window as unknown as {
              __stops: { name: string; href: string | null; dropOn: boolean }[];
            }
          ).__stops,
      );
      // The first record is the Top bar CV link itself.
      expect(stops).toHaveLength(12);
      for (const stop of stops) expect(stop.dropOn, stop.name).toBe(true);

      // The Email stop's href is #contact or a mailto: link, depending on the
      // build; either counts as the one Email stop.
      const names = stops
        .slice(1)
        .map((stop) =>
          stop.name === m.Hero.email &&
          (stop.href === '#contact' || stop.href?.startsWith('mailto:'))
            ? 'email'
            : stop.name,
        );
      expect(names).toEqual([
        `${m.Hero.viewCv} ${m.TopBar.cvHint}`,
        m.Hero.seeDropTracker,
        m.Hero.github,
        m.Hero.linkedin,
        'email',
        ...sections.map(({ key }, i) => `${i + 1}${m.Sections[key].title}`),
      ]);
    });
  }
});

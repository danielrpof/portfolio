import { expect, test, type Page } from '@playwright/test';
import en from '../src/messages/en.json';
import es from '../src/messages/es.json';
import {
  finalState,
  heroAnimations,
  needleDropAtDcl,
  settleNeedleDrop,
} from './needle-drop-helpers';

const messages = { en, es };
const locales = ['en', 'es'] as const;

// A settled element has no transform: computed `none`, or the identity matrix.
const IDENTITY = /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/;

const SCRIPT_CHUNKS = /\/_next\/static\/chunks\/.*\.js(\?.*)?$/;
const WEB_FONTS = /\.woff2(\?.*)?$/;

const dropOn = (page: Page) =>
  page.evaluate(() =>
    document.documentElement.hasAttribute('data-needle-drop'),
  );

const playedFlag = (page: Page) =>
  page.evaluate(() => sessionStorage.getItem('needle-drop-played'));

// Clicks the Spanish link in the language switch on /en and waits until the
// Spanish page has rendered.
async function switchToSpanish(page: Page) {
  await page
    .getByRole('navigation', { name: en.LocaleSwitch.label })
    .getByRole('link', { name: en.LocaleSwitch.es })
    .click();
  await page.waitForURL((url) => /^\/es\/?$/.test(url.pathname));
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
}

// The pulse runs on the dot's ::after ring. Its computed style is read
// directly, so the check holds even if getAnimations() missed pseudo-elements.
const pulseStyle = (page: Page) =>
  page.evaluate(() => {
    const dot = document.querySelector('[data-hero] [data-needle-last]')!;
    const ring = getComputedStyle(dot, '::after');
    return {
      dropOn: document.documentElement.hasAttribute('data-needle-drop'),
      name: ring.animationName,
      iterations: ring.animationIterationCount,
    };
  });

test.describe('needle drop with motion allowed', () => {
  test.use({ reducedMotion: 'no-preference' });

  for (const locale of locales) {
    test(`the needle drop plays once on a first visit and settles on /${locale}`, async ({
      page,
    }) => {
      const readAtDcl = await needleDropAtDcl(page);
      await page.goto(`/${locale}`);

      expect(await readAtDcl()).toBe(true);
      expect(await heroAnimations(page)).toBeGreaterThan(0);

      await settleNeedleDrop(page);
      expect(
        await page.evaluate(() => sessionStorage.getItem('needle-drop-played')),
      ).toBe('1');
      expect(await heroAnimations(page)).toBe(0);
    });

    test(`the live dot pulses twice and nothing animates after the drop on /${locale}`, async ({
      page,
    }) => {
      await page.goto(`/${locale}`);

      const during = await pulseStyle(page);
      expect(during.dropOn).toBe(true);
      expect(during.name).not.toBe('none');
      expect(during.iterations).toBe('2');

      await settleNeedleDrop(page);
      const after = await pulseStyle(page);
      expect(after.name).toBe('none');
      expect(await heroAnimations(page)).toBe(0);
    });

    test(`every hero animation is finite and ends by 2300ms on /${locale}`, async ({
      page,
    }) => {
      await page.goto(`/${locale}`);

      const endTimes = await page.evaluate(() => {
        const hero = document.querySelector('[data-hero]')!;
        return document
          .getAnimations()
          .filter((animation) => {
            if (animation.playState === 'finished') return false;
            const target = (animation.effect as KeyframeEffect | null)?.target;
            return target instanceof Element && hero.contains(target);
          })
          .map((animation) =>
            // Sent as text so an infinite end time arrives unchanged.
            String(animation.effect!.getComputedTiming().endTime),
          );
      });

      expect(endTimes.length).toBeGreaterThan(0);
      for (const endTime of endTimes) {
        const ms = Number(endTime);
        expect(Number.isFinite(ms), endTime).toBe(true);
        expect(ms).toBeLessThanOrEqual(2300);
      }
    });
  }
});

test.describe('replay', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('a second full load in the same tab stays at rest', async ({ page }) => {
    const readAtDcl = await needleDropAtDcl(page);
    await page.goto('/en');
    expect(await readAtDcl()).toBe(true);
    await settleNeedleDrop(page);
    expect(await playedFlag(page)).toBe('1');

    await page.reload();
    expect(await readAtDcl()).toBe(false);
    expect(await heroAnimations(page)).toBe(0);
  });

  test('a locale switch after the drop lands at rest, and going back stays at rest', async ({
    page,
  }) => {
    const readAtDcl = await needleDropAtDcl(page);
    await page.goto('/en');
    expect(await readAtDcl()).toBe(true);
    await settleNeedleDrop(page);

    await switchToSpanish(page);
    expect(await dropOn(page)).toBe(false);
    expect(await heroAnimations(page)).toBe(0);

    await page.goBack();
    await page.waitForURL((url) => /^\/en\/?$/.test(url.pathname));
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(await dropOn(page)).toBe(false);
    expect(await heroAnimations(page)).toBe(0);
  });

  test('switching locale mid-drop leaves the new hero at rest and the name whole', async ({
    page,
  }) => {
    // Records whether the drop was still running when the click landed. The
    // window survives the in-app locale switch, so the value can be read after.
    await page.addInitScript(() => {
      document.addEventListener(
        'click',
        () => {
          (window as unknown as { __dropAtClick: boolean }).__dropAtClick =
            document.documentElement.hasAttribute('data-needle-drop');
        },
        true,
      );
    });
    const readAtDcl = await needleDropAtDcl(page);
    await page.goto('/en');

    // Hydrated: a click is now an in-app navigation, not a full page load.
    await expect(page.locator('html')).toHaveAttribute('data-motion-ready', '');
    // The click must really happen mid-drop; a machine too slow for that
    // fails here instead of passing without testing anything.
    expect(await dropOn(page)).toBe(true);

    await switchToSpanish(page);
    expect(
      await page.evaluate(
        () => (window as unknown as { __dropAtClick?: boolean }).__dropAtClick,
      ),
    ).toBe(true);

    expect(await dropOn(page)).toBe(false);
    expect(await heroAnimations(page)).toBe(0);
    expect(await playedFlag(page)).toBe('1');

    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1).toHaveAccessibleName(es.Hero.name);
    expect(es.Hero.name).toBe('Daniel Restrepo');
    const letters = await h1
      .locator('[data-hero-letters] > span > span')
      .evaluateAll((spans) =>
        spans.map((span) => {
          const style = getComputedStyle(span);
          return { opacity: style.opacity, transform: style.transform };
        }),
      );
    expect(letters).toHaveLength(14);
    for (const letter of letters) {
      expect(letter).toEqual({ opacity: '1', transform: 'none' });
    }

    await page.reload();
    expect(await readAtDcl()).toBe(false);
  });
});

// Coming back to the homepage from another page of the same locale keeps
// <html> and its attributes, so the drop must end before the hero goes away or
// the hero built on the way back would replay it.
test.describe('back navigation from the case study', () => {
  test.use({ reducedMotion: 'no-preference' });

  for (const locale of locales) {
    const m = messages[locale];
    const home = new RegExp(`^/${locale}/?$`);
    const caseStudyPath = `/${locale}/projects/drop-tracker`;

    // Follows the section's own link to the case study and waits for the page.
    async function openCaseStudy(page: Page) {
      await page
        .locator('#drop-tracker')
        .getByRole('link', { name: m.DropTracker.caseStudy })
        .click();
      await page.waitForURL((url) => url.pathname === caseStudyPath);
      await expect(
        page.getByRole('heading', { level: 1, name: m.CaseStudy.title }),
      ).toBeVisible();
    }

    async function goBackHome(page: Page) {
      await page.goBack();
      await page.waitForURL((url) => home.test(url.pathname));
      await expect(page.locator('[data-hero]')).toBeVisible();
    }

    test(`returns to a hero at rest after the drop has settled on /${locale}`, async ({
      page,
    }) => {
      const readAtDcl = await needleDropAtDcl(page);
      await page.goto(`/${locale}`);
      expect(await readAtDcl()).toBe(true);
      await settleNeedleDrop(page);

      await openCaseStudy(page);
      await goBackHome(page);

      expect(await dropOn(page)).toBe(false);
      expect(await heroAnimations(page)).toBe(0);
    });

    test(`returns to a hero at rest when the visitor left mid-drop on /${locale}`, async ({
      page,
    }) => {
      // Records whether the drop was still running when the click landed. The
      // window survives the in-app navigation, so the value can be read after.
      await page.addInitScript(() => {
        document.addEventListener(
          'click',
          () => {
            (window as unknown as { __dropAtClick: boolean }).__dropAtClick =
              document.documentElement.hasAttribute('data-needle-drop');
          },
          true,
        );
      });
      await page.goto(`/${locale}`);

      // Hydrated: the click is now an in-app navigation, and it must really
      // happen mid-drop; a machine too slow for that fails here instead of
      // passing without testing anything.
      await expect(page.locator('html')).toHaveAttribute(
        'data-motion-ready',
        '',
      );
      expect(await dropOn(page)).toBe(true);

      await openCaseStudy(page);
      expect(
        await page.evaluate(
          () =>
            (window as unknown as { __dropAtClick?: boolean }).__dropAtClick,
        ),
      ).toBe(true);

      await goBackHome(page);
      expect(await dropOn(page)).toBe(false);
      expect(await heroAnimations(page)).toBe(0);
    });

    // Negative control: with the attribute set on the case study page, the hero
    // built on the way back does animate, so the count in the tests above can
    // see a replay. The attribute is set on the other page because that is the
    // moment it would have to survive for a replay to happen.
    test(`counts a replay when the drop is left switched on, on /${locale}`, async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await settleNeedleDrop(page);

      await openCaseStudy(page);
      await page.evaluate(() =>
        document.documentElement.setAttribute('data-needle-drop', ''),
      );

      await goBackHome(page);
      await expect.poll(() => heroAnimations(page)).toBeGreaterThan(0);
    });
  }
});

// The hero at rest: every animated part opaque and unmoved, and the live dot's
// ring transparent (it only shows while it pulses).
function expectAtRest(parts: Awaited<ReturnType<typeof finalState>>) {
  expect(parts).toHaveLength(21);
  for (const { part, opacity, transform } of parts) {
    if (part === 'ring') {
      expect(opacity, part).toBe('0');
      continue;
    }
    expect(opacity, part).toBe('1');
    expect(transform, part).toMatch(IDENTITY);
  }
}

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  for (const locale of locales) {
    test(`the hero is at rest from the start and matches a settled drop on /${locale}`, async ({
      page,
      browser,
      baseURL,
      viewport,
    }) => {
      const readAtDcl = await needleDropAtDcl(page);
      await page.goto(`/${locale}`);
      expect(
        await page.evaluate(
          () => matchMedia('(prefers-reduced-motion: reduce)').matches,
        ),
      ).toBe(true);
      expect(await readAtDcl()).toBe(false);
      expect(await dropOn(page)).toBe(false);
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(
        0,
      );
      const reduced = await finalState(page);

      const context = await browser.newContext({
        reducedMotion: 'no-preference',
        baseURL,
        viewport,
      });
      try {
        const moving = await context.newPage();
        const movingAtDcl = await needleDropAtDcl(moving);
        await moving.goto(`/${locale}`);
        expect(await movingAtDcl()).toBe(true);
        await settleNeedleDrop(moving);
        expect(await finalState(moving)).toEqual(reduced);
      } finally {
        await context.close();
      }
    });
  }
});

test.describe('JavaScript disabled', () => {
  test.use({ javaScriptEnabled: false });

  for (const locale of locales) {
    test(`the hero shows its final state and Email points at the contact section on /${locale}`, async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await expect(page.locator('html')).not.toHaveAttribute(
        'data-needle-drop',
      );
      expectAtRest(await finalState(page));
      await expect(
        page.locator('[data-hero-ctas]').getByRole('link', {
          name: messages[locale].Hero.email,
          exact: true,
        }),
      ).toHaveAttribute('href', '#contact');
    });
  }
});

test.describe('blocked storage', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('unreadable storage skips the drop and leaves the hero at rest', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Storage.prototype.getItem = function () {
        throw new DOMException('The operation is insecure.', 'SecurityError');
      };
    });
    const readAtDcl = await needleDropAtDcl(page);
    await page.goto('/en');

    expect(
      await page.evaluate(() => {
        try {
          sessionStorage.getItem('needle-drop-played');
          return false;
        } catch {
          return true;
        }
      }),
    ).toBe(true);
    // Motion is allowed and the gate ran: only the drop was skipped.
    await expect(page.locator('html')).toHaveAttribute('data-motion', '');
    expect(await readAtDcl()).toBe(false);
    expect(await heroAnimations(page)).toBe(0);
  });
});

test.describe('blocked script chunks', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('the drop still runs and finishes on CSS timing alone', async ({
    page,
  }) => {
    await page.route(SCRIPT_CHUNKS, (route) => route.abort());
    const readAtDcl = await needleDropAtDcl(page);
    await page.goto('/en');

    expect(await readAtDcl()).toBe(true);
    expect(await heroAnimations(page)).toBeGreaterThan(0);

    // The drop's clock starts on the first frame that renders it, which a busy
    // machine can push past the load event. Each animation's own start on the
    // document timeline anchors the 2.3s envelope, so the check holds on any
    // machine and the envelope itself is asserted.
    const envelope = await page.evaluate(async () => {
      const hero = document.querySelector('[data-hero]')!;
      const animations = document.getAnimations().filter((animation) => {
        const target = (animation.effect as KeyframeEffect | null)?.target;
        return target instanceof Element && hero.contains(target);
      });
      await Promise.all(animations.map((animation) => animation.ready));
      const starts = animations.map((animation) => Number(animation.startTime));
      const ends = animations.map(
        (animation) =>
          Number(animation.startTime) +
          Number(animation.effect!.getComputedTiming().endTime),
      );
      return {
        count: animations.length,
        start: Math.min(...starts),
        end: Math.max(...ends),
      };
    });
    expect(envelope.count).toBeGreaterThan(0);
    expect(envelope.end - envelope.start).toBeLessThanOrEqual(2300);

    await page.waitForFunction(
      (end) => Number(document.timeline.currentTime) > end,
      envelope.end,
    );
    expect(await heroAnimations(page)).toBe(0);
    expectAtRest(await finalState(page));
    // No client piece ran, so nothing removed the attribute.
    await expect(page.locator('html')).not.toHaveAttribute('data-motion-ready');
    expect(await dropOn(page)).toBe(true);
  });
});

test.describe('layout during the needle drop', () => {
  test.use({ reducedMotion: 'no-preference' });

  for (const locale of locales) {
    for (const [width, height] of [
      [390, 844],
      [1440, 900],
    ] as const) {
      test(`nothing shifts while the drop plays at ${width}x${height} on /${locale}`, async ({
        page,
      }) => {
        await page.addInitScript(() => {
          const w = window as unknown as {
            __shift: number;
            __shiftObserver: PerformanceObserver;
          };
          w.__shift = 0;
          const add = (entries: PerformanceEntryList) => {
            for (const entry of entries as (PerformanceEntry & {
              value: number;
              hadRecentInput: boolean;
            })[]) {
              if (!entry.hadRecentInput) w.__shift += entry.value;
            }
          };
          w.__shiftObserver = new PerformanceObserver((list) =>
            add(list.getEntries()),
          );
          w.__shiftObserver.observe({ type: 'layout-shift', buffered: true });
        });
        // The web fonts are held back so the page keeps its fallback face.
        // A font arriving after the first paint swaps in and reflows text on
        // its own, whatever the hero is doing; that is a font-loading matter,
        // not the drop's. With the swap out of the way, the only thing that
        // could move the layout here is the drop.
        await page.route(WEB_FONTS, (route) => route.abort());
        const readAtDcl = await needleDropAtDcl(page);
        await page.setViewportSize({ width, height });
        await page.goto(`/${locale}`);
        expect(await readAtDcl()).toBe(true);
        expect(
          await page.evaluate(() =>
            PerformanceObserver.supportedEntryTypes.includes('layout-shift'),
          ),
        ).toBe(true);

        // Covers the whole drop, even when a busy machine starts it late.
        await settleNeedleDrop(page);
        await page.waitForFunction(() => performance.now() > 2600);
        // Precondition: no web font was applied. The metric-matched fallback
        // faces are local fonts and always load, so they are left out.
        const fonts = await page.evaluate(() => {
          const faces = [...document.fonts].filter(
            (face) => !/ fallback$/i.test(face.family),
          );
          return {
            faces: faces.length,
            loaded: faces.filter((face) => face.status === 'loaded').length,
          };
        });
        expect(fonts.faces).toBeGreaterThan(0);
        expect(fonts.loaded).toBe(0);
        const shift = await page.evaluate(() => {
          const w = window as unknown as {
            __shift: number;
            __shiftObserver: PerformanceObserver;
          };
          for (const entry of w.__shiftObserver.takeRecords() as (PerformanceEntry & {
            value: number;
            hadRecentInput: boolean;
          })[]) {
            if (!entry.hadRecentInput) w.__shift += entry.value;
          }
          return w.__shift;
        });
        expect(shift).toBe(0);
      });
    }

    test(`the page never scrolls sideways while the record spins at 390x844 on /${locale}`, async ({
      page,
    }) => {
      await page.addInitScript(() => {
        document.addEventListener('DOMContentLoaded', () => {
          const w = window as unknown as {
            __overflow: { max: number; frames: number; done: boolean };
          };
          const root = document.documentElement;
          w.__overflow = {
            max: root.scrollWidth - root.clientWidth,
            frames: 0,
            done: false,
          };
          const sample = () => {
            w.__overflow.max = Math.max(
              w.__overflow.max,
              root.scrollWidth - root.clientWidth,
            );
            w.__overflow.frames += 1;
            // Runs past 2.5s and until the drop has ended, so a late start
            // on a busy machine is still sampled to the end.
            if (
              performance.now() > 2500 &&
              !root.hasAttribute('data-needle-drop')
            ) {
              w.__overflow.done = true;
            } else requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        });
      });
      const readAtDcl = await needleDropAtDcl(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/${locale}`);
      expect(await readAtDcl()).toBe(true);

      await page.waitForFunction(
        () =>
          (window as unknown as { __overflow?: { done: boolean } }).__overflow
            ?.done === true,
      );
      const overflow = await page.evaluate(
        () =>
          (
            window as unknown as {
              __overflow: { max: number; frames: number };
            }
          ).__overflow,
      );
      expect(overflow.frames).toBeGreaterThan(10);
      expect(overflow.max).toBeLessThanOrEqual(0);
    });
  }
});

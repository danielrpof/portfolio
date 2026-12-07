import { expect, type Page } from '@playwright/test';

// Shared needle-drop helpers. This file is not a spec, so Playwright does not
// collect it.

// Waits until the hero has ended its needle drop. The drop ends by 2.3s on
// CSS timing and the client piece removes the attribute by 2.8s at the latest.
export async function settleNeedleDrop(page: Page) {
  await expect(page.locator('html')).not.toHaveAttribute('data-needle-drop', {
    timeout: 4000,
  });
}

// Counts the animations that have not finished and run on an element inside
// the hero. A pseudo-element animation reports its host element as the target.
export function heroAnimations(page: Page): Promise<number> {
  return page.evaluate(() => {
    const hero = document.querySelector('[data-hero]');
    if (!hero) return 0;
    return document.getAnimations().filter((animation) => {
      if (animation.playState === 'finished') return false;
      const target = (animation.effect as KeyframeEffect | null)?.target;
      return target instanceof Element && hero.contains(target);
    }).length;
  });
}

// Records, at DOMContentLoaded, whether <html> already had data-needle-drop.
// Call before `goto`; the returned reader gives the recorded value.
export async function needleDropAtDcl(
  page: Page,
): Promise<() => Promise<boolean | undefined>> {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      (window as unknown as { __needleDropAtDcl: boolean }).__needleDropAtDcl =
        document.documentElement.hasAttribute('data-needle-drop');
    });
  });
  return () =>
    page.evaluate(
      () =>
        (window as unknown as { __needleDropAtDcl?: boolean })
          .__needleDropAtDcl,
    );
}

export type FinalStatePart = {
  part: string;
  opacity: string;
  transform?: string;
};

// Snapshots the computed opacity and transform of every element the needle
// drop animates, in a fixed order: cover, record, disc, the 14 letters, tag,
// calls to action and notification, then the opacity of the live dot's ring.
// At rest the ring is transparent; every other part is opaque and unmoved.
export async function finalState(page: Page): Promise<FinalStatePart[]> {
  return page.evaluate(() => {
    const hero = document.querySelector('[data-hero]')!;
    const read = (part: string, el: Element | null): FinalStatePart => {
      if (!el) throw new Error(`missing hero part: ${part}`);
      const style = getComputedStyle(el);
      return { part, opacity: style.opacity, transform: style.transform };
    };
    const record = hero.querySelector('[data-hero-record]');
    const letters = [
      ...hero.querySelectorAll('[data-hero-letters] > span > span'),
    ];
    const dot = hero.querySelector('[data-needle-last]');
    if (!dot) throw new Error('missing hero part: dot');
    return [
      read('cover', hero.querySelector('[data-hero-cover]')),
      read('record', record),
      read('disc', record?.firstElementChild ?? null),
      ...letters.map((letter, i) => read(`letter ${i}`, letter)),
      read('tag', hero.querySelector('[data-hero-tag]')),
      read('ctas', hero.querySelector('[data-hero-ctas]')),
      read('notif', hero.querySelector('[data-hero-notif]')),
      { part: 'ring', opacity: getComputedStyle(dot, '::after').opacity },
    ];
  });
}

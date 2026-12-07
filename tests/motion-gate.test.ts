import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MOTION_ATTR,
  MOTION_FAILSAFE_MS,
  MOTION_GATE,
  MOTION_READY_ATTR,
  NEEDLE_DROP_ATTR,
  NEEDLE_DROP_FLAG,
} from '../src/lib/motion-gate';
import { parseCss } from './css-parse';
import { evaluateMs, splitTopLevel } from './css-timing';

// Vitest runs from the repo root; import.meta.url is not a file URL under jsdom.
const srcDir = path.join(process.cwd(), 'src');
const entranceCss = readFileSync(path.join(srcDir, 'app/entrance.css'), 'utf8');

const html = () => document.documentElement;
const runGate = () => new Function(MOTION_GATE)();
const stubMedia = (matches: boolean) =>
  vi.stubGlobal('matchMedia', () => ({ matches }));

describe('MOTION_GATE', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sets data-motion when reduced motion does not match', () => {
    stubMedia(false);
    runGate();
    expect(html().hasAttribute(MOTION_ATTR)).toBe(true);
  });

  it('removes data-motion after the failsafe unless the page is ready', () => {
    stubMedia(false);
    runGate();
    vi.advanceTimersByTime(MOTION_FAILSAFE_MS - 1);
    expect(html().hasAttribute(MOTION_ATTR)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(html().hasAttribute(MOTION_ATTR)).toBe(false);
  });

  it('keeps data-motion when data-motion-ready was set first', () => {
    stubMedia(false);
    runGate();
    html().setAttribute(MOTION_READY_ATTR, '');
    vi.advanceTimersByTime(MOTION_FAILSAFE_MS * 2);
    expect(html().hasAttribute(MOTION_ATTR)).toBe(true);
  });

  it('sets nothing when reduced motion matches', () => {
    stubMedia(true);
    runGate();
    vi.advanceTimersByTime(MOTION_FAILSAFE_MS * 2);
    expect(html().hasAttribute(MOTION_ATTR)).toBe(false);
  });

  it('sets nothing and does not throw when matchMedia throws', () => {
    vi.stubGlobal('matchMedia', () => {
      throw new Error('unsupported');
    });
    expect(() => runGate()).not.toThrow();
    expect(html().hasAttribute(MOTION_ATTR)).toBe(false);
  });

  it('sets both attributes when no needle-drop flag is stored', () => {
    stubMedia(false);
    runGate();
    expect(html().hasAttribute(MOTION_ATTR)).toBe(true);
    expect(html().hasAttribute(NEEDLE_DROP_ATTR)).toBe(true);
  });

  it('sets both attributes when the stored flag is empty', () => {
    sessionStorage.setItem(NEEDLE_DROP_FLAG, '');
    stubMedia(false);
    runGate();
    expect(html().hasAttribute(MOTION_ATTR)).toBe(true);
    expect(html().hasAttribute(NEEDLE_DROP_ATTR)).toBe(true);
  });

  it.each(['1', 'true', '0', 'x'])(
    'skips the needle drop when the stored flag is %j',
    (value) => {
      sessionStorage.setItem(NEEDLE_DROP_FLAG, value);
      stubMedia(false);
      runGate();
      expect(html().hasAttribute(MOTION_ATTR)).toBe(true);
      expect(html().hasAttribute(NEEDLE_DROP_ATTR)).toBe(false);
    },
  );

  it('sets neither attribute when reduced motion matches', () => {
    stubMedia(true);
    runGate();
    expect(html().hasAttribute(MOTION_ATTR)).toBe(false);
    expect(html().hasAttribute(NEEDLE_DROP_ATTR)).toBe(false);
  });

  it('treats unreadable storage as played and keeps the failsafe', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    stubMedia(false);
    expect(() => runGate()).not.toThrow();
    expect(html().hasAttribute(MOTION_ATTR)).toBe(true);
    expect(html().hasAttribute(NEEDLE_DROP_ATTR)).toBe(false);
    vi.advanceTimersByTime(MOTION_FAILSAFE_MS);
    expect(html().hasAttribute(MOTION_ATTR)).toBe(false);
  });

  it('sets the needle-drop attribute after data-motion and before the timer', () => {
    const motion = MOTION_GATE.indexOf(`setAttribute('${MOTION_ATTR}'`);
    const needle = MOTION_GATE.indexOf(`setAttribute('${NEEDLE_DROP_ATTR}'`);
    const timer = MOTION_GATE.indexOf('setTimeout');
    expect(motion).toBeGreaterThan(-1);
    expect(needle).toBeGreaterThan(motion);
    expect(timer).toBeGreaterThan(needle);
  });

  it('is a plain string with no template placeholder and one 3000', () => {
    expect(typeof MOTION_GATE).toBe('string');
    expect(MOTION_GATE).not.toMatch(/\$\{|undefined|\[object/);
    expect(MOTION_GATE.match(/3000/g)).toHaveLength(1);
    expect(MOTION_FAILSAFE_MS).toBe(3000);
  });
});

type Timing = { property: string; duration: number; delay: number };

// Reads the `transition` shorthand of the first non-hidden rule matching the
// attribute selector: name, duration, easing (var(--ease-*)), optional delay.
function transitionTimings(attribute: string, index = 0): Timing[] {
  const timings: Timing[] = [];
  parseCss(entranceCss).walkRules((rule) => {
    const isBase = rule.selector.trim() === `[${attribute}]`;
    if (!isBase) return;
    rule.walkDecls('transition', (decl) => {
      for (const layer of splitTopLevel(decl.value, ',')) {
        const [property, ...rest] = splitTopLevel(layer, ' ');
        const times = rest.filter((token) => !token.startsWith('var(--ease'));
        timings.push({
          property,
          duration: evaluateMs(times[0], index),
          delay: times[1] === undefined ? 0 : evaluateMs(times[1], index),
        });
      }
    });
  });
  return timings;
}

const end = (timings: Timing[]) =>
  Math.max(...timings.map(({ duration, delay }) => duration + delay));
const start = (timings: Timing[]) =>
  Math.min(...timings.map(({ delay }) => delay));

describe('entrance.css timings resolved against tokens.css', () => {
  it('moves only transform and opacity for every element', () => {
    for (const attribute of [
      'data-entrance-heading',
      'data-entrance-intro',
      'data-entrance-item',
    ]) {
      const properties = transitionTimings(attribute).map((t) => t.property);
      expect(properties.sort(), attribute).toEqual(['opacity', 'transform']);
    }
  });

  it('ends the heading at 400ms with no delay', () => {
    const heading = transitionTimings('data-entrance-heading');
    expect(start(heading)).toBe(0);
    expect(end(heading)).toBe(400);
  });

  it('ends the intro at 400ms after a 100ms delay', () => {
    const intro = transitionTimings('data-entrance-intro');
    expect(start(intro)).toBe(100);
    expect(end(intro)).toBe(400);
  });

  it('ends item i at 200 + 60 x min(i, 3) + 200, never later than 580ms', () => {
    const ends = [0, 1, 2, 3, 4, 9].map((i) =>
      end(transitionTimings('data-entrance-item', i)),
    );
    expect(ends).toEqual([400, 460, 520, 580, 580, 580]);
    expect(Math.max(...ends)).toBeLessThanOrEqual(580);
  });

  it('orders delays heading < intro < item 0 < 1 < 2 < 3 and item 4 = item 3', () => {
    const heading = start(transitionTimings('data-entrance-heading'));
    const intro = start(transitionTimings('data-entrance-intro'));
    const items = [0, 1, 2, 3, 4].map((i) =>
      start(transitionTimings('data-entrance-item', i)),
    );
    expect([heading, intro, ...items.slice(0, 4)]).toEqual([
      0, 100, 200, 260, 320, 380,
    ]);
    const ordered = [heading, intro, ...items.slice(0, 4)];
    ordered.slice(1).forEach((delay, i) => {
      expect(delay).toBeGreaterThan(ordered[i]);
    });
    expect(items[4]).toBe(items[3]);
  });
});

describe('entrance.css hidden states', () => {
  const hiddenRules: Array<{
    selectors: string[];
    transform: string | undefined;
    insideNoPreference: boolean;
  }> = [];

  parseCss(entranceCss).walkRules((rule) => {
    let opacity: string | undefined;
    let transform: string | undefined;
    rule.walkDecls((decl) => {
      if (decl.prop === 'opacity') opacity = decl.value;
      if (decl.prop === 'transform') transform = decl.value;
    });
    if (opacity !== '0') return;
    const parent = rule.parent;
    hiddenRules.push({
      selectors: rule.selectors,
      transform,
      insideNoPreference:
        parent?.type === 'atrule' &&
        (parent as { params?: string }).params ===
          '(prefers-reduced-motion: no-preference)',
    });
  });

  it('has hidden rules to check', () => {
    expect(hiddenRules.length).toBeGreaterThanOrEqual(2);
  });

  it('hides only under html[data-motion] ... :not([data-seen])', () => {
    for (const { selectors } of hiddenRules) {
      for (const selector of selectors) {
        expect(selector.startsWith('html[data-motion]'), selector).toBe(true);
        expect(selector, selector).toContain(':not([data-seen])');
      }
    }
  });

  it('hides only inside prefers-reduced-motion: no-preference', () => {
    for (const { selectors, insideNoPreference } of hiddenRules) {
      expect(insideNoPreference, selectors.join(', ')).toBe(true);
    }
  });

  it('slides the heading 100% and the rest 12px', () => {
    const transforms = new Map(
      hiddenRules.flatMap(({ selectors, transform }) =>
        selectors.map((selector) => [selector, transform] as const),
      ),
    );
    for (const [selector, transform] of transforms) {
      expect(transform, selector).toBe(
        selector.endsWith('[data-entrance-heading]')
          ? 'translateY(100%)'
          : 'translateY(12px)',
      );
    }
  });

  it('never uses clip-path', () => {
    expect(entranceCss).not.toMatch(/clip-path/);
  });
});

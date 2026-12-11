// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { NEEDLE_DROP_BACKSTOP_MS } from '../src/lib/motion-gate';
import { parseCss, type CssRoot } from './css-parse';
import { evaluateMs, splitTopLevel } from './css-timing';

// The hero's needle drop is spread over three CSS modules (keyframes are local
// to each module). This test resolves every needle-drop animation against
// tokens.css and pins the timing table, the order, the scoping and the rule
// that the pitch never moves.

const srcDir = path.join(process.cwd(), 'src');
const files = {
  cover: 'components/Hero/HeroCover.module.css',
  hero: 'components/Hero/Hero.module.css',
  notification: 'components/DropNotification/DropNotification.module.css',
} as const;
type FileKey = keyof typeof files;

const roots = Object.fromEntries(
  Object.entries(files).map(([key, file]) => [
    key,
    parseCss(readFileSync(path.join(srcDir, file), 'utf8')),
  ]),
) as Record<FileKey, CssRoot>;

const ATTR = ':global(html[data-needle-drop])';
const NO_PREFERENCE = '(prefers-reduced-motion: no-preference)';

type Parsed = {
  name: string;
  easing: string[];
  iterations: string[];
  fills: string[];
  times: string[];
};

// Shorthand order: name, duration, easing, delay, iteration count, fill.
function parseAnimation(value: string): Parsed {
  const [name, ...rest] = splitTopLevel(value, ' ');
  const parsed: Parsed = {
    name,
    easing: [],
    iterations: [],
    fills: [],
    times: [],
  };
  for (const token of rest) {
    if (token.startsWith('var(--ease')) parsed.easing.push(token);
    else if (/^\d+$/.test(token)) parsed.iterations.push(token);
    else if (/^(backwards|forwards|both|none)$/.test(token))
      parsed.fills.push(token);
    else parsed.times.push(token);
  }
  return parsed;
}

type Found = {
  file: FileKey;
  selector: string;
  parentParams: string | undefined;
  parentIsTopLevel: boolean;
  parsed: Parsed;
};

const animations: Found[] = [];
for (const file of Object.keys(files) as FileKey[]) {
  roots[file].walkDecls('animation', (decl) => {
    const rule = decl.parent as { selector?: string; parent?: unknown };
    const parent = rule.parent as
      | {
          type: string;
          name?: string;
          params?: string;
          parent?: { type: string };
        }
      | undefined;
    animations.push({
      file,
      selector: rule.selector ?? '',
      parentParams:
        parent?.type === 'atrule' && parent.name === 'media'
          ? parent.params
          : undefined,
      parentIsTopLevel: parent?.parent?.type === 'root',
      parsed: parseAnimation(decl.value),
    });
  });
}

const roles = {
  cover: { file: 'cover', selector: `${ATTR} .cover` },
  record: { file: 'cover', selector: `${ATTR} .record` },
  disc: { file: 'cover', selector: `${ATTR} .disc` },
  letter: { file: 'cover', selector: `${ATTR} .ch` },
  tag: { file: 'cover', selector: `${ATTR} .tag` },
  ctas: { file: 'hero', selector: `${ATTR} .ctas` },
  notif: { file: 'hero', selector: `${ATTR} .notif` },
  pulse: {
    file: 'notification',
    selector: `${ATTR} .dot[data-needle-last]::after`,
  },
} as const;
type Role = keyof typeof roles;

function animationOf(role: Role): Found {
  const { file, selector } = roles[role];
  const matches = animations.filter(
    (found) => found.file === file && found.selector === selector,
  );
  if (matches.length !== 1) {
    throw new Error(`${selector} has ${matches.length} animations, expected 1`);
  }
  return matches[0];
}

type Timing = { delay: number; duration: number; count: number; end: number };

function timing(role: Role, index = 0): Timing {
  const { parsed } = animationOf(role);
  const duration = evaluateMs(parsed.times[0], index);
  const delay =
    parsed.times[1] === undefined ? 0 : evaluateMs(parsed.times[1], index);
  const count =
    parsed.iterations[0] === undefined ? 1 : Number(parsed.iterations[0]);
  return { delay, duration, count, end: delay + duration * count };
}

const LETTERS = Array.from({ length: 14 }, (_, i) => i);

// Declarations of the from and to steps of a top-level keyframe.
function keyframeSteps(file: FileKey, name: string) {
  const steps: Record<string, Record<string, string>> = {};
  let declared = 0;
  roots[file].walkAtRules('keyframes', (atRule) => {
    if (atRule.params !== name) return;
    if (atRule.parent?.type === 'root') declared += 1;
    atRule.walkRules((rule) => {
      const step: Record<string, string> = {};
      rule.walkDecls((decl) => {
        step[decl.prop] = decl.value;
      });
      steps[rule.selector] = step;
    });
  });
  return { declared, steps };
}

describe('needle-drop timing table, resolved against tokens.css', () => {
  it.each([
    ['cover', 0, 280, 1, 280],
    ['record', 280, 400, 1, 680],
    ['disc', 280, 1100, 1, 1380],
    ['ctas', 900, 280, 1, 1180],
    ['tag', 1000, 280, 1, 1280],
    ['notif', 1100, 400, 1, 1500],
    ['pulse', 1500, 400, 2, 2300],
  ] as const)(
    '%s starts at %ims, lasts %ims x %i, ends at %ims',
    (role, delay, duration, count, end) => {
      expect(timing(role)).toEqual({ delay, duration, count, end });
    },
  );

  it.each(LETTERS)('letter %i starts at 500 + 40i and lasts 400ms', (i) => {
    expect(timing('letter', i)).toEqual({
      delay: 500 + 40 * i,
      duration: 400,
      count: 1,
      end: 900 + 40 * i,
    });
  });
});

describe('needle-drop joins and order', () => {
  it('starts the record the instant the sleeve finishes fading', () => {
    expect(timing('record').delay).toBe(timing('cover').end);
    expect(timing('disc').delay).toBe(timing('cover').end);
  });

  it('starts the first pulse the instant the notification lands', () => {
    expect(timing('pulse').delay).toBe(timing('notif').end);
  });

  it('starts sleeve < record = disc < letter 0 < CTAs < tag < letter 13 < notification < pulse', () => {
    const starts = [
      timing('cover').delay,
      timing('record').delay,
      timing('letter', 0).delay,
      timing('ctas').delay,
      timing('tag').delay,
      timing('letter', 13).delay,
      timing('notif').delay,
      timing('pulse').delay,
    ];
    starts.slice(1).forEach((start, i) => {
      expect(start).toBeGreaterThan(starts[i]);
    });
    expect(timing('disc').delay).toBe(timing('record').delay);
  });

  it('sets the letters in 40ms apart, left to right', () => {
    LETTERS.slice(1).forEach((i) => {
      expect(timing('letter', i).delay - timing('letter', i - 1).delay).toBe(
        40,
      );
    });
  });

  it('lands the notification last and ends the pulse last, before the backstop', () => {
    const entranceEnds = [
      ...(['cover', 'record', 'disc', 'ctas', 'tag'] as const).map(
        (role) => timing(role).end,
      ),
      ...LETTERS.map((i) => timing('letter', i).end),
    ];
    expect(timing('notif').end).toBeGreaterThan(Math.max(...entranceEnds));
    expect(timing('pulse').end).toBe(2300);
    expect(timing('pulse').end).toBeGreaterThan(timing('notif').end);
    expect(timing('pulse').end).toBeLessThan(NEEDLE_DROP_BACKSTOP_MS);
  });
});

describe('needle-drop scoping', () => {
  it('has exactly the eight needle-drop animations and no others', () => {
    expect(animations).toHaveLength(Object.keys(roles).length);
    for (const role of Object.keys(roles) as Role[]) animationOf(role);
  });

  it('keys every animation on the attribute, inside the no-preference query', () => {
    for (const found of animations) {
      expect(found.selector.startsWith(ATTR), found.selector).toBe(true);
      expect(found.parentParams, found.selector).toBe(NO_PREFERENCE);
      expect(found.parentIsTopLevel, found.selector).toBe(true);
    }
  });

  it('uses --ease-out, a backwards fill and one run (two for the pulse)', () => {
    for (const role of Object.keys(roles) as Role[]) {
      const { parsed } = animationOf(role);
      expect(parsed.easing, role).toEqual(['var(--ease-out)']);
      expect(parsed.fills, role).toEqual(['backwards']);
      expect(parsed.times.length, role).toBeLessThanOrEqual(2);
      expect(parsed.iterations, role).toEqual(role === 'pulse' ? ['2'] : []);
    }
  });

  it('never loops and uses no animation longhands', () => {
    for (const file of Object.keys(files) as FileKey[]) {
      roots[file].walkDecls((decl) => {
        expect(decl.value, `${file} ${decl.prop}`).not.toMatch(/infinite/);
        const inKeyframes =
          decl.parent?.parent?.type === 'atrule' &&
          (decl.parent.parent as { name: string }).name === 'keyframes';
        if (!inKeyframes) {
          expect(decl.prop.startsWith('animation-'), decl.prop).toBe(false);
        }
      });
    }
  });
});

describe('needle-drop keyframes', () => {
  it.each([
    ['cover', 'cover-fade', { from: { opacity: '0' } }],
    ['cover', 'record-slide', { from: { transform: 'translateX(-27%)' } }],
    [
      'cover',
      'record-spin',
      { from: { transform: 'none' }, to: { transform: 'rotate(720deg)' } },
    ],
    [
      'cover',
      'letter-in',
      {
        from: {
          opacity: '0',
          transform: 'translateY(0.5em) rotate(6deg)',
        },
      },
    ],
    ['cover', 'fade-in', { from: { opacity: '0' } }],
    ['hero', 'fade-in', { from: { opacity: '0' } }],
    [
      'hero',
      'rise-in',
      {
        from: { opacity: '0', transform: 'translateY(var(--space-md))' },
      },
    ],
    [
      'notification',
      'live-pulse',
      {
        from: { opacity: '0.6', transform: 'scale(1)' },
        to: { opacity: '0', transform: 'scale(3)' },
      },
    ],
  ] as const)(
    '%s declares %s with the design contract steps',
    (file, name, expected) => {
      const { declared, steps } = keyframeSteps(file, name);
      expect(declared).toBe(1);
      expect(steps).toEqual(expected);
    },
  );

  // The record slides out from behind the sleeve, so at the first frame its
  // left edge must not sit left of the sleeve's left edge. The sleeve fills the
  // slot, so as fractions of the slot: the record's resting left edge is
  // 1 - inset-inline-end - inline-size, and translateX(p%) moves it by p% of
  // its own width.
  it('starts the record slide with the record fully behind the sleeve', () => {
    const record: Record<string, string> = {};
    roots.cover.walkRules('.record', (rule) => {
      if (rule.parent?.type !== 'root') return;
      rule.walkDecls((decl) => {
        record[decl.prop] = decl.value;
      });
    });
    const percent = (value: string | undefined) => {
      const match = /^(-?[\d.]+)%$/.exec(value ?? '');
      if (!match) throw new Error(`expected a percentage, got ${value}`);
      return Number(match[1]) / 100;
    };
    const width = percent(record['inline-size']);
    const restLeft = 1 - percent(record['inset-inline-end']) - width;

    const from = keyframeSteps('cover', 'record-slide').steps.from.transform;
    const shift = /^translateX\((-?[\d.]+%)\)$/.exec(from)?.[1];
    const startLeft = restLeft + percent(shift) * width;

    expect(startLeft).toBeGreaterThanOrEqual(0);
  });

  it('declares every referenced keyframe in the same module', () => {
    for (const found of animations) {
      expect(keyframeSteps(found.file, found.parsed.name).declared).toBe(1);
    }
  });
});

describe('the needle drop never hides content at rest or blocks clicks', () => {
  it('sets opacity 0 outside keyframes only on the resting pulse ring', () => {
    const hidden: string[] = [];
    for (const file of Object.keys(files) as FileKey[]) {
      roots[file].walkDecls('opacity', (decl) => {
        const rule = decl.parent as {
          type: string;
          selector?: string;
          parent?: { type: string; name?: string };
        };
        const inKeyframes =
          rule.parent?.type === 'atrule' && rule.parent.name === 'keyframes';
        if (!inKeyframes && decl.value.trim() === '0') {
          hidden.push(`${file} ${rule.selector}`);
        }
      });
    }
    expect(hidden).toEqual(['notification .dot::after']);
  });

  it('promotes layers only under the attribute, on the record and the disc', () => {
    const promoted: string[] = [];
    for (const file of Object.keys(files) as FileKey[]) {
      roots[file].walkDecls('will-change', (decl) => {
        const selector = (decl.parent as { selector?: string }).selector ?? '';
        expect(selector.startsWith(ATTR), selector).toBe(true);
        expect(decl.value).toBe('transform');
        promoted.push(selector);
      });
    }
    expect(promoted.sort()).toEqual([`${ATTR} .disc`, `${ATTR} .record`]);
  });

  it('declares no clip-path and no pointer-events', () => {
    for (const file of Object.keys(files) as FileKey[]) {
      roots[file].walkDecls((decl) => {
        expect(decl.prop, file).not.toBe('clip-path');
        expect(decl.prop, file).not.toBe('pointer-events');
      });
    }
  });

  it('never moves, fades or promotes the pitch', () => {
    const motion = new Set([
      'animation',
      'transition',
      'transform',
      'opacity',
      'will-change',
    ]);
    for (const file of Object.keys(files) as FileKey[]) {
      roots[file].walkRules((rule) => {
        if (!/\.(headline|lede|pitch)\b/.test(rule.selector)) return;
        rule.walkDecls((decl) => {
          expect(motion.has(decl.prop), `${rule.selector} ${decl.prop}`).toBe(
            false,
          );
        });
      });
    }
  });
});

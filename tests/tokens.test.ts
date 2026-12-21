// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PALETTE } from '../src/lib/palette';
import { THEME_COLOR } from '../src/lib/theme-color';
import { parseCss } from './css-parse';

const tokensPath = new URL('../src/app/tokens.css', import.meta.url);
const root = parseCss(readFileSync(tokensPath, 'utf8'), tokensPath.pathname);

function declarations(prop: string): string[] {
  const values: string[] = [];
  root.walkDecls(prop, (decl) => {
    values.push(decl.value);
  });
  return values;
}

function single(prop: string): string {
  const values = declarations(prop);
  if (values.length !== 1) {
    throw new Error(`${prop} is declared ${values.length} times, expected 1`);
  }
  return values[0];
}

function ms(prop: string): number {
  const match = /^(\d+(?:\.\d+)?)ms$/.exec(single(prop));
  if (!match) throw new Error(`${prop} is not a millisecond value`);
  return Number(match[1]);
}

const palette = {
  '--bg': '#2B0F16',
  '--surface': '#44161F',
  '--line': '#5A2330',
  '--head': '#D7DBE2',
  '--text': '#ECE3DE',
  '--muted': '#B88A92',
  '--hi': '#FFD60A',
} as const;

describe('palette tokens', () => {
  it.each(Object.entries(palette))('%s has its DSGN-01 value', (prop, hex) => {
    expect(single(prop).toLowerCase()).toBe(hex.toLowerCase());
  });

  it('declares each palette property exactly once', () => {
    for (const prop of Object.keys(palette)) {
      expect(declarations(prop), prop).toHaveLength(1);
    }
  });

  it('gives the browser UI the --bg colour', () => {
    expect(THEME_COLOR.toLowerCase()).toBe(single('--bg').toLowerCase());
  });

  it.each(Object.entries(PALETTE))(
    'keeps PALETTE.%s equal to its token',
    (key, hex) => {
      expect(hex.toLowerCase()).toBe(single('--' + key).toLowerCase());
    },
  );

  it('covers every palette token in PALETTE', () => {
    expect(Object.keys(PALETTE).sort()).toEqual(
      Object.keys(palette)
        .map((prop) => prop.slice(2))
        .sort(),
    );
  });

  it('derives the browser UI colour from PALETTE.bg', () => {
    expect(THEME_COLOR).toBe(PALETTE.bg);
  });

  it('is dark only, with no theme toggle', () => {
    expect(single('color-scheme')).toBe('dark');
  });
});

describe('layering and motion tokens', () => {
  it('orders the z layers grain < content < nowbar < list', () => {
    const z = ['--z-grain', '--z-content', '--z-nowbar', '--z-list'].map((p) =>
      Number(single(p)),
    );
    expect(z).toEqual([...z].sort((a, b) => a - b));
    expect(new Set(z).size).toBe(4);
  });

  it('keeps every duration at 600ms or less', () => {
    const durations: string[] = [];
    root.walkDecls(/^--dur-/, (decl) => {
      durations.push(decl.prop);
    });
    expect(durations.length).toBeGreaterThan(0);
    for (const prop of durations) {
      expect(ms(prop), prop).toBeLessThanOrEqual(600);
    }
  });

  it('keeps the slowest entrance step at 600ms or less (580ms)', () => {
    const slowest =
      ms('--entrance-item-delay') +
      3 * ms('--entrance-item-step') +
      ms('--entrance-item-dur');
    expect(slowest).toBe(580);
    expect(slowest).toBeLessThanOrEqual(600);
  });

  it('plays the pipeline run-through in 530ms, at most 600ms', () => {
    // Five steps start 90ms apart; the last one settles in 170ms. The `--dur-`
    // walk above does not see these tokens, so they are asserted here.
    expect(ms('--pipe-run-step')).toBe(90);
    expect(ms('--pipe-run-dur')).toBe(170);
    const total = 4 * ms('--pipe-run-step') + ms('--pipe-run-dur');
    expect(total).toBe(530);
    expect(total).toBeLessThanOrEqual(600);
  });

  it('dims an unlit pipeline step to 22% opacity', () => {
    expect(single('--pipe-dim')).toBe('0.22');
  });

  it('keeps the spring easing verbatim as a linear() function', () => {
    expect(single('--ease-spring').startsWith('linear(')).toBe(true);
  });
});

describe('breakpoint', () => {
  it('has exactly one @media rule and it is (min-width: 860px)', () => {
    const queries: string[] = [];
    root.walkAtRules('media', (rule) => {
      queries.push(rule.params);
    });
    expect(queries).toEqual(['(min-width: 860px)']);
  });
});

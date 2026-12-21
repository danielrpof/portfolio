// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PALETTE } from '../src/lib/palette';
import { parseCss } from './css-parse';

type Rgb = [number, number, number];

function parseHex(hex: string): Rgb {
  const raw = hex.trim().replace(/^#/, '');
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((c) => c + c)
          .join('')
      : raw;
  if (!/^[0-9a-f]{6}$/i.test(full)) throw new Error(`Not a hex colour: ${hex}`);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as Rgb;
}

function luminance([r, g, b]: Rgb): number {
  const [lr, lg, lb] = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

function ratioRgb(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function ratio(a: string, b: string): number {
  return ratioRgb(parseHex(a), parseHex(b));
}

function composite(fg: Rgb, alpha: number, bg: Rgb): Rgb {
  return fg.map((c, i) => c * alpha + bg[i] * (1 - alpha)) as Rgb;
}

// WCAG AA for normal text, inclusive at the threshold.
function passesAA(r: number): boolean {
  return r >= 4.5;
}

const tokensPath = new URL('../src/app/tokens.css', import.meta.url);
const tokens = parseCss(readFileSync(tokensPath, 'utf8'), tokensPath.pathname);

function token(name: string): string {
  let value: string | undefined;
  tokens.walkDecls(name, (decl) => {
    value ??= decl.value;
  });
  if (value === undefined)
    throw new Error(`Token ${name} is not in tokens.css`);
  return value;
}

const round = (n: number) => Math.round(n * 100) / 100;
const rgb = (name: string) => parseHex(token(name));

const GRAIN: Rgb = [255, 230, 217];
const GRAIN_ALPHA = 0.04;

const pairs: [string, string, number][] = [
  ['--text', '--bg', 14.04],
  ['--head', '--bg', 12.79],
  ['--muted', '--bg', 5.99],
  ['--hi', '--bg', 12.58],
  ['--text', '--surface', 12.03],
  ['--head', '--surface', 10.95],
  ['--muted', '--surface', 5.14],
  ['--hi', '--surface', 10.78],
];

describe('design contract contrast table (read from tokens.css)', () => {
  it.each(pairs)('%s on %s is %d', (fg, bg, expected) => {
    const r = ratioRgb(rgb(fg), rgb(bg));
    expect(round(r)).toBe(expected);
  });

  it('keeps every listed text pair at AA or better (hi on surface is non-text)', () => {
    for (const [fg, bg] of pairs.filter(([fg]) => fg !== '--hi')) {
      expect(passesAA(ratioRgb(rgb(fg), rgb(bg))), `${fg} on ${bg}`).toBe(true);
    }
  });

  it('documents muted on line as the failing pair', () => {
    const r = ratioRgb(rgb('--muted'), rgb('--line'));
    expect(round(r)).toBe(4.13);
    expect(passesAA(r)).toBe(false);
  });
});

describe('grain worst case at 0.04 alpha', () => {
  const under = (bgName: string) => composite(GRAIN, GRAIN_ALPHA, rgb(bgName));

  it('muted on surface stays at 4.66', () => {
    const r = ratioRgb(rgb('--muted'), under('--surface'));
    expect(round(r)).toBe(4.66);
    expect(passesAA(r)).toBe(true);
  });

  it('muted on bg is 5.50 and text on surface is 10.92', () => {
    expect(round(ratioRgb(rgb('--muted'), under('--bg')))).toBe(5.5);
    expect(round(ratioRgb(rgb('--text'), under('--surface')))).toBe(10.92);
  });
});

describe('translucent desktop bar (surface at 96%)', () => {
  it('keeps muted text at 4.71 over the accent and 4.68 over body text', () => {
    const overHi = composite(rgb('--surface'), 0.96, rgb('--hi'));
    const overText = composite(rgb('--surface'), 0.96, rgb('--text'));
    expect(round(ratioRgb(rgb('--muted'), overHi))).toBe(4.71);
    expect(round(ratioRgb(rgb('--muted'), overText))).toBe(4.68);
  });
});

// A two-stop linear-gradient painted in sRGB interpolates each channel
// linearly, so the colour t of the way along it is a straight channel mix.
function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return a.map((c, i) => c + (b[i] - c) * t) as Rgb;
}

describe('cover gradient from --line to --bg', () => {
  const at = (t: number) => mix(rgb('--line'), rgb('--bg'), t);

  it('keeps the muted tag at 5.03 to 5.36 where it sits (48% to 65% along)', () => {
    const start = ratioRgb(rgb('--muted'), at(0.48));
    const end = ratioRgb(rgb('--muted'), at(0.65));
    expect(round(start)).toBe(5.03);
    expect(round(end)).toBe(5.36);
    expect(passesAA(start)).toBe(true);
    expect(end).toBeGreaterThan(start);
  });

  it('is anchored to the tokens: the textless top corner is the 4.13 failure', () => {
    const r = ratioRgb(rgb('--muted'), at(0));
    expect(round(r)).toBe(4.13);
    expect(passesAA(r)).toBe(false);
  });

  it.each([0.25, 0.48, 0.65, 1])(
    'keeps the two-tone name at AA %d of the way along',
    (t) => {
      for (const fg of ['--hi', '--head']) {
        const r = ratioRgb(rgb(fg), at(t));
        expect(passesAA(r), `${fg} at ${t}`).toBe(true);
        expect(r).toBeGreaterThanOrEqual(9.63);
        expect(r).toBeLessThanOrEqual(12.79);
      }
    },
  );
});

// The excerpt's ground is color-mix(in srgb, --surface 55%, --bg) and its
// emphasised line lays 12% of --hi over that ground.
describe('code excerpt on the case study page', () => {
  const ground = mix(rgb('--bg'), rgb('--surface'), 0.55);
  const emphasised = mix(ground, rgb('--hi'), 0.12);

  it.each([
    ['text on the ground', '--text', ground, 12.97],
    ['line numbers on the ground', '--muted', ground, 5.54],
    ['the emphasised line text', '--head', emphasised, 8.92],
    ['the emphasised line number', '--hi', emphasised, 8.78],
  ] as const)('%s is %d', (_name, fg, bg, expected) => {
    const r = ratioRgb(rgb(fg), bg);
    expect(round(r)).toBe(expected);
    expect(passesAA(r)).toBe(true);
  });
});

// The dashed pull-request group stroke is --muted at 70% over --bg. During the
// pipeline run-through every step starts at --pipe-dim opacity, so its text is
// --text at that share over --bg. The dim state only exists while the motion
// gate is on and the run has not started (never with reduced motion or without
// script), and the stage list under the drawing is never dimmed.
describe('pipeline diagram', () => {
  const NON_TEXT_MINIMUM = 3;

  it('keeps the dashed pull-request stroke at 3.58, above the 3:1 non-text minimum', () => {
    const stroke = mix(rgb('--bg'), rgb('--muted'), 0.7);
    const r = ratioRgb(stroke, rgb('--bg'));
    expect(round(r)).toBe(3.58);
    expect(r).toBeGreaterThanOrEqual(NON_TEXT_MINIMUM);
  });

  it('documents the transient dim state as 1.82, below the minimum', () => {
    const dim = Number(token('--pipe-dim'));
    expect(dim).toBe(0.22);
    const text = mix(rgb('--bg'), rgb('--text'), dim);
    const r = ratioRgb(text, rgb('--bg'));
    expect(round(r)).toBe(1.82);
    expect(r).toBeLessThan(NON_TEXT_MINIMUM);
  });
});

// The link preview image has no grain and draws the palette values directly.
// The name is a three-stop fade (text, head, muted) over the ground, with its
// last stop also able to cross a ring; the headline can cross a ring too; the
// tag sits where no ring reaches. The rings themselves are decorative.
describe('preview image', () => {
  const LARGE_TEXT_MINIMUM = 3;

  it.each([
    ['name, top stop, on the ground', 'text', 'bg', 14.04, LARGE_TEXT_MINIMUM],
    [
      'name, middle stop, on the ground',
      'head',
      'bg',
      12.79,
      LARGE_TEXT_MINIMUM,
    ],
    [
      'name, bottom stop, on the ground',
      'muted',
      'bg',
      5.99,
      LARGE_TEXT_MINIMUM,
    ],
    ['name, bottom stop, on a ring', 'muted', 'line', 4.13, LARGE_TEXT_MINIMUM],
    ['headline on the ground', 'head', 'bg', 12.79, 4.5],
    ['headline on a ring', 'head', 'line', 8.8, 4.5],
    ['tag on the ground', 'muted', 'bg', 5.99, 4.5],
  ] as const)('%s is %d, at least %d', (_name, fg, bg, expected, minimum) => {
    const r = ratio(PALETTE[fg], PALETTE[bg]);
    expect(round(r)).toBe(expected);
    expect(r).toBeGreaterThanOrEqual(minimum);
  });

  it('draws the same colours the tokens declare', () => {
    expect(PALETTE.bg).toBe(token('--bg'));
    expect(PALETTE.line).toBe(token('--line'));
    expect(PALETTE.text).toBe(token('--text'));
    expect(PALETTE.head).toBe(token('--head'));
    expect(PALETTE.muted).toBe(token('--muted'));
  });
});

describe('contrast helpers', () => {
  it('treats the AA threshold as inclusive (adjacency)', () => {
    expect(passesAA(4.5)).toBe(true);
    expect(passesAA(4.49)).toBe(false);
  });

  it('throws for a token missing from tokens.css (empty)', () => {
    expect(() => token('--not-a-token')).toThrow(/not in tokens\.css/);
  });

  it('parses 3 and 6 digit hex in either case identically (encoding)', () => {
    expect(ratio('#fff', '#000')).toBe(ratio('#FFFFFF', '#000000'));
    expect(ratio('#FfF', '#000')).toBe(ratio('#ffffff', '#000000'));
    expect(round(ratio('#fff', '#000'))).toBe(21);
  });

  it('is symmetric for every tested pair (ordering)', () => {
    for (const [fg, bg] of pairs) {
      expect(ratioRgb(rgb(fg), rgb(bg))).toBe(ratioRgb(rgb(bg), rgb(fg)));
    }
    expect(ratio('#fff', '#2b0f16')).toBe(ratio('#2b0f16', '#fff'));
  });
});

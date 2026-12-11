import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseCss } from './css-parse';

// import.meta.dirname rather than a file URL: the jsdom environment replaces
// the global URL class, which then rejects file: URLs.
const globalsPath = path.join(import.meta.dirname, '../src/app/globals.css');
const root = parseCss(readFileSync(globalsPath, 'utf8'), globalsPath);

function declValue(prop: string): string {
  let value: string | undefined;
  let rules = 0;
  root.walkRules('body::before', (rule) => {
    rules += 1;
    rule.walkDecls(prop, (decl) => {
      value = decl.value;
    });
  });
  if (rules === 0) throw new Error('globals.css has no body::before rule');
  if (value === undefined) throw new Error(`body::before has no ${prop}`);
  return value;
}

function grainUri(): string {
  const match = /url\("(data:image\/svg\+xml,[^"]+)"\)/.exec(
    declValue('background-image'),
  );
  if (!match) throw new Error('body::before has no SVG data URI');
  return match[1];
}

function grainSvg(): Document {
  const prefix = 'data:image/svg+xml,';
  const svg = decodeURIComponent(grainUri().slice(prefix.length));
  return new DOMParser().parseFromString(svg, 'image/svg+xml');
}

describe('grain layer', () => {
  it('is one fixed, click-through layer behind content, tiled at 160px', () => {
    expect(declValue('position')).toBe('fixed');
    expect(declValue('pointer-events')).toBe('none');
    expect(declValue('z-index')).toBe('var(--z-grain)');
    expect(declValue('background-size')).toBe('160px 160px');
  });

  it('encodes the tile with %23 and no raw #', () => {
    const uri = grainUri();
    expect(uri.startsWith('data:image/svg+xml,')).toBe(true);
    expect(uri).toContain('%23');
    expect(uri).not.toContain('#');
  });

  it('decodes to well-formed SVG with the fractal noise filter', () => {
    const doc = grainSvg();
    expect(doc.querySelector('parsererror')).toBeNull();
    const turbulence = doc.querySelector('feTurbulence');
    expect(turbulence?.getAttribute('type')).toBe('fractalNoise');
    expect(turbulence?.getAttribute('baseFrequency')).toBe('0.8');
    expect(turbulence?.getAttribute('numOctaves')).toBe('1');
    expect(turbulence?.getAttribute('stitchTiles')).toBe('stitch');
    expect(
      doc.querySelector('filter')?.getAttribute('color-interpolation-filters'),
    ).toBe('sRGB');
  });

  it('caps the alpha row at 0.04 (design contract ceiling 0.05)', () => {
    const matrix = grainSvg().querySelector('feColorMatrix');
    expect(matrix?.getAttribute('type')).toBe('matrix');
    const values = (matrix?.getAttribute('values') ?? '')
      .trim()
      .split(/\s+/)
      .map(Number);
    expect(values).toHaveLength(20);
    expect(values.slice(15)).toEqual([0.04, 0, 0, 0, 0]);
    expect(values.slice(0, 5)).toEqual([0, 0, 0, 0, 1]);
    expect(values.slice(5, 10)).toEqual([0, 0, 0, 0, 0.902]);
    expect(values.slice(10, 15)).toEqual([0, 0, 0, 0, 0.851]);
    expect(Math.max(...values.slice(15))).toBeLessThanOrEqual(0.05);
  });
});

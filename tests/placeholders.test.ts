// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  frameSvg,
  MAX_CLIP_BYTES,
  readPalette,
} from '../scripts/generate-placeholders.mts';
import { parseCss } from './css-parse';

const tokensPath = new URL('../src/app/tokens.css', import.meta.url);
const tokensCss = readFileSync(tokensPath, 'utf8');
const root = parseCss(tokensCss, tokensPath.pathname);

function token(prop: string): string {
  const values: string[] = [];
  root.walkDecls(prop, (decl) => {
    values.push(decl.value);
  });
  if (values.length !== 1) {
    throw new Error(`${prop} is declared ${values.length} times, expected 1`);
  }
  return values[0];
}

function ratio(prop: string): number {
  const match = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(token(prop));
  if (!match) throw new Error(`${prop} is not a ratio`);
  return Number(match[1]) / Number(match[2]);
}

function read(name: string): Buffer {
  return readFileSync(
    new URL(`../public/placeholders/${name}`, import.meta.url),
  );
}

function pngSize(name: string): { width: number; height: number } {
  const bytes = read(name);
  expect(bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe('placeholder files', () => {
  it('draws the poster at 1280 x 720', () => {
    expect(pngSize('poster.png')).toEqual({ width: 1280, height: 720 });
  });

  it.each(['watchlist.png', 'history.png'])('draws %s at 800 x 600', (name) => {
    expect(pngSize(name)).toEqual({ width: 800, height: 600 });
  });

  it('writes the clip as WebM within the size limit', () => {
    const clip = read('demo.webm');
    expect(clip.subarray(0, 4).toString('hex')).toBe('1a45dfa3');
    expect(clip.length).toBeGreaterThan(0);
    expect(clip.length).toBeLessThanOrEqual(MAX_CLIP_BYTES);
    expect(MAX_CLIP_BYTES).toBe(51200);
  });

  it('matches the poster to the video ratio token', () => {
    const { width, height } = pngSize('poster.png');
    expect(width / height).toBeCloseTo(ratio('--ratio-video'), 5);
  });

  it.each(['watchlist.png', 'history.png'])(
    'matches %s to the screenshot ratio token',
    (name) => {
      const { width, height } = pngSize(name);
      expect(width / height).toBeCloseTo(ratio('--ratio-shot'), 5);
    },
  );
});

describe('generator helpers', () => {
  it('reads the surface and line colours from the tokens file', () => {
    expect(readPalette(tokensCss)).toEqual({
      surface: token('--surface'),
      line: token('--line'),
    });
  });

  it('throws when a colour token is missing', () => {
    expect(() => readPalette(':root { --surface: #111111; }')).toThrow(
      '--line',
    );
    expect(() => readPalette(':root { --line: #222222; }')).toThrow(
      '--surface',
    );
  });

  it('draws a fill and a cross with no text', () => {
    const svg = frameSvg({
      width: 800,
      height: 600,
      stroke: 6,
      surface: '#111111',
      line: '#222222',
    });
    expect(svg).not.toContain('<text');
    expect(svg).toContain('#111111');
    expect(svg).toContain('#222222');
    expect(svg).toContain('stroke-width="6"');
    expect(svg.match(/<rect/g)).toHaveLength(1);
    expect(svg.match(/<path/g)).toHaveLength(1);
  });
});

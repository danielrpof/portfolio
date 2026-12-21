// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ICON_TIERS,
  icoFromPngs,
  iconSvg,
  type IconTier,
} from '../scripts/generate-icons.mts';
import { PALETTE } from '../src/lib/palette';

const appDir = new URL('../src/app/', import.meta.url);

function read(name: string): Buffer {
  return readFileSync(new URL(name, appDir));
}

const PNG_SIGNATURE = '89504e470d0a1a0a';

function pngHeader(png: Buffer) {
  expect(png.subarray(0, 8).toString('hex')).toBe(PNG_SIGNATURE);
  return {
    width: png.readUInt32BE(16),
    height: png.readUInt32BE(20),
    colourType: png[25],
  };
}

// Reads the container back: the header, the directory and each frame's bytes.
function parseIco(bytes: Buffer) {
  const count = bytes.readUInt16LE(4);
  const frames = Array.from({ length: count }, (_, index) => {
    const at = 6 + index * 16;
    const length = bytes.readUInt32LE(at + 8);
    const offset = bytes.readUInt32LE(at + 12);
    return {
      width: bytes[at] === 0 ? 256 : bytes[at],
      height: bytes[at + 1] === 0 ? 256 : bytes[at + 1],
      planes: bytes.readUInt16LE(at + 4),
      bitCount: bytes.readUInt16LE(at + 6),
      data: bytes.subarray(offset, offset + length),
    };
  });
  return {
    reserved: bytes.readUInt16LE(0),
    type: bytes.readUInt16LE(2),
    count,
    frames,
  };
}

function circles(svg: string): { r: number; attrs: string }[] {
  return [
    ...svg.matchAll(/<circle cx="32" cy="32" r="([\d.]+)" ([^/]*)\/>/g),
  ].map((match) => ({ r: Number(match[1]), attrs: match[2] }));
}

describe('iconSvg', () => {
  it('draws the small tier with one groove ring, a 12.5 label and no hole', () => {
    const drawn = circles(iconSvg({ tier: 'small', rounded: true }));
    const grooves = drawn.filter(({ attrs }) => attrs.includes('fill="none"'));
    expect(grooves).toHaveLength(1);
    expect(grooves[0].r).toBe(26.5);
    expect(drawn.some(({ r }) => r === 12.5)).toBe(true);
    expect(drawn.some(({ r }) => r === 2.2)).toBe(false);
  });

  it.each([
    ['small', 1, false],
    ['medium', 3, true],
    ['large', 5, true],
  ] as [IconTier, number, boolean][])(
    'draws the %s tier with %i rings and the hole is %s',
    (tier, rings, hole) => {
      const drawn = circles(iconSvg({ tier, rounded: true }));
      expect(
        drawn.filter(({ attrs }) => attrs.includes('fill="none"')),
      ).toHaveLength(rings);
      expect(drawn.some(({ r }) => r === 2.2)).toBe(hole);
      expect(ICON_TIERS[tier].rings).toHaveLength(rings);
    },
  );

  it('rounds the tile only when asked', () => {
    expect(iconSvg({ tier: 'large', rounded: true })).toContain('rx="14"');
    expect(iconSvg({ tier: 'large', rounded: false })).toContain('rx="0"');
  });

  it('sets a pixel size only when asked', () => {
    const openingTag = (svg: string) => svg.slice(0, svg.indexOf('>') + 1);
    expect(openingTag(iconSvg({ tier: 'small', rounded: true }))).not.toContain(
      'width=',
    );
    expect(
      openingTag(iconSvg({ tier: 'small', rounded: true, size: 48 })),
    ).toContain('width="48" height="48"');
  });
});

describe('icon files', () => {
  it('ships the four static icons', () => {
    for (const name of [
      'icon.svg',
      'favicon.ico',
      'icon1.png',
      'apple-icon.png',
    ]) {
      expect(read(name).length, name).toBeGreaterThan(0);
    }
  });

  it('keeps icon.svg equal to what the generator draws', () => {
    expect(read('icon.svg').toString('utf8')).toBe(
      iconSvg({ tier: 'small', rounded: true }),
    );
  });

  it('uses only palette colours in icon.svg', () => {
    const svg = read('icon.svg').toString('utf8');
    const colours = [...svg.matchAll(/(?:fill|stroke)="([^"]+)"/g)].map(
      (match) => match[1],
    );
    expect(colours.length).toBeGreaterThan(0);
    const allowed = new Set<string>([...Object.values(PALETTE), 'none']);
    for (const colour of colours) {
      expect(allowed.has(colour), colour).toBe(true);
    }
  });

  it('holds 16, 32 and 48 pixel PNG frames in favicon.ico', () => {
    const ico = parseIco(read('favicon.ico'));
    expect([ico.reserved, ico.type, ico.count]).toEqual([0, 1, 3]);
    expect(ico.frames.map(({ width, height }) => [width, height])).toEqual([
      [16, 16],
      [32, 32],
      [48, 48],
    ]);
    for (const frame of ico.frames) {
      expect([frame.planes, frame.bitCount]).toEqual([1, 32]);
      const header = pngHeader(frame.data);
      expect([header.width, header.height]).toEqual([
        frame.width,
        frame.height,
      ]);
    }
  });

  it('draws apple-icon.png at 180 x 180 with no alpha channel', () => {
    const { width, height, colourType } = pngHeader(read('apple-icon.png'));
    expect([width, height]).toEqual([180, 180]);
    // Colour type 2 is RGB; 4 and 6 carry an alpha channel.
    expect(colourType).toBe(2);
  });

  it('draws icon1.png at 96 x 96', () => {
    const { width, height } = pngHeader(read('icon1.png'));
    expect([width, height]).toEqual([96, 96]);
  });

  it('has no icon route file anywhere under src/app', () => {
    const routeFile = /^(icon|apple-icon|favicon)\d*\.(js|jsx|ts|tsx)$/;
    const found = (
      readdirSync(appDir, { recursive: true, encoding: 'utf8' }) as string[]
    ).filter((entry) => routeFile.test(path.basename(entry)));
    expect(found).toEqual([]);
  });
});

describe('icoFromPngs', () => {
  it('writes a header and directory that read back', () => {
    const first = Buffer.from(`${PNG_SIGNATURE}0102`, 'hex');
    const second = Buffer.from(`${PNG_SIGNATURE}03040506`, 'hex');
    const ico = parseIco(
      icoFromPngs([
        { size: 16, png: first },
        { size: 256, png: second },
      ]),
    );
    expect([ico.reserved, ico.type, ico.count]).toEqual([0, 1, 2]);
    expect(ico.frames.map(({ width }) => width)).toEqual([16, 256]);
    expect(ico.frames[0].data.equals(first)).toBe(true);
    expect(ico.frames[1].data.equals(second)).toBe(true);
  });

  it('refuses no frames and a frame size outside 1 to 256', () => {
    expect(() => icoFromPngs([])).toThrow();
    expect(() =>
      icoFromPngs([{ size: 257, png: Buffer.from(PNG_SIGNATURE, 'hex') }]),
    ).toThrow();
  });
});

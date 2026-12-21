// Writes the site icons: a small vinyl record on an oxblood tile. The mark is
// built as one SVG string from the palette module, in three tiers so it stays
// legible at every size: one thick ring and a big label at 16 and 32 pixels,
// more rings and a spindle hole as the icon grows.
//
// The outputs are committed to src/app/. This script runs only by hand
// (`node scripts/generate-icons.mts`); neither CI nor any package script runs
// it. Rerun it after the palette or the tier table changes.

import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Browser } from '@playwright/test';
import { PALETTE } from '../src/lib/palette.ts';

export type IconTier = 'small' | 'medium' | 'large';

export type TierSpec = {
  // Radii of the groove rings, in the 64-unit drawing space.
  rings: readonly number[];
  stroke: number;
  label: number;
  hole: boolean;
};

export const ICON_TIERS: Record<IconTier, TierSpec> = {
  small: { rings: [26.5], stroke: 4, label: 12.5, hole: false },
  medium: { rings: [27, 22.5, 18], stroke: 1.5, label: 10.5, hole: true },
  large: {
    rings: [28.5, 25.5, 22.5, 19.5, 16.5],
    stroke: 1,
    label: 10.5,
    hole: true,
  },
};

export type IconOptions = {
  tier: IconTier;
  // False draws a square tile, for icons a platform masks itself.
  rounded: boolean;
  // Adds a width and height in pixels; without it the SVG scales freely.
  size?: number;
};

const DISC_RADIUS = 29.5;
const HOLE_RADIUS = 2.2;
const TILE_RADIUS = 14;

export function iconSvg({ tier, rounded, size }: IconOptions): string {
  const { rings, stroke, label, hole } = ICON_TIERS[tier];
  const dimensions =
    size === undefined ? '' : ` width="${size}" height="${size}"`;
  const circle = (r: number, attrs: string) =>
    `<circle cx="32" cy="32" r="${r}" ${attrs}/>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg"${dimensions} viewBox="0 0 64 64">` +
    `<rect width="64" height="64" rx="${rounded ? TILE_RADIUS : 0}" fill="${PALETTE.bg}"/>` +
    circle(DISC_RADIUS, `fill="${PALETTE.surface}"`) +
    rings
      .map((r) =>
        circle(
          r,
          `fill="none" stroke="${PALETTE.muted}" stroke-width="${stroke}"`,
        ),
      )
      .join('') +
    circle(label, `fill="${PALETTE.hi}"`) +
    (hole ? circle(HOLE_RADIUS, `fill="${PALETTE.bg}"`) : '') +
    `</svg>`
  );
}

export type IcoFrame = {
  // Pixel width and height of the square frame, 1 to 256.
  size: number;
  png: Buffer;
};

// An ICO file is a 6-byte header (reserved 0, type 1, frame count), one 16-byte
// directory entry per frame, then the frames. Each frame here is a whole PNG
// file, which every current browser reads.
export function icoFromPngs(frames: readonly IcoFrame[]): Buffer {
  if (frames.length === 0) throw new Error('icons: an ICO needs a frame');
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);

  let offset = header.length + 16 * frames.length;
  const entries = frames.map(({ size, png }) => {
    if (!Number.isInteger(size) || size < 1 || size > 256) {
      throw new Error(`icons: frame size ${size} is outside 1 to 256`);
    }
    // The size bytes hold 0 for a frame of 256.
    const sizeByte = size === 256 ? 0 : size;
    const entry = Buffer.alloc(16);
    entry.writeUInt8(sizeByte, 0); // width
    entry.writeUInt8(sizeByte, 1); // height
    entry.writeUInt8(0, 2); // colours in the palette: none
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // colour planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...frames.map(({ png }) => png)]);
}

type RenderOptions = IconOptions & {
  size: number;
  // True keeps the area outside the tile transparent (an RGBA PNG); false
  // leaves an opaque RGB PNG, which a square tile fills edge to edge.
  transparent: boolean;
};

async function render(
  browser: Browser,
  { size, transparent, ...icon }: RenderOptions,
): Promise<Buffer> {
  const page = await browser.newPage({
    viewport: { width: size, height: size },
  });
  try {
    await page.setContent(
      `<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block}</style>` +
        iconSvg({ ...icon, size }),
    );
    return await page.screenshot({ type: 'png', omitBackground: transparent });
  } finally {
    await page.close();
  }
}

async function main() {
  const outDir = 'src/app';
  await mkdir(outDir, { recursive: true });

  await writeFile(
    path.join(outDir, 'icon.svg'),
    iconSvg({ tier: 'small', rounded: true }),
  );

  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch();
  try {
    await writeFile(
      path.join(outDir, 'icon1.png'),
      await render(browser, {
        size: 96,
        tier: 'large',
        rounded: true,
        transparent: true,
      }),
    );
    // iOS masks the icon itself and fills any transparency with black, so this
    // one has a square tile and no alpha channel.
    await writeFile(
      path.join(outDir, 'apple-icon.png'),
      await render(browser, {
        size: 180,
        tier: 'large',
        rounded: false,
        transparent: false,
      }),
    );

    const frames: IcoFrame[] = [];
    for (const [size, tier] of [
      [16, 'small'],
      [32, 'small'],
      [48, 'medium'],
    ] as const) {
      const png = await render(browser, {
        size,
        tier,
        rounded: true,
        transparent: true,
      });
      frames.push({ size, png });
    }
    await writeFile(path.join(outDir, 'favicon.ico'), icoFromPngs(frames));
  } finally {
    await browser.close();
  }

  for (const name of [
    'icon.svg',
    'favicon.ico',
    'icon1.png',
    'apple-icon.png',
  ]) {
    const { size } = await stat(path.join(outDir, name));
    console.log(`icons: ${name} (${size} bytes)`);
  }
}

if (import.meta.filename === path.resolve(process.argv[1] ?? '')) {
  try {
    await main();
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}

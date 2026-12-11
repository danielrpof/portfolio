// Writes the placeholder media shown in the drop-tracker section: a poster, a
// short silent clip and two screenshots. Each is a flat frame in the site's
// own palette with a corner-to-corner cross, and no text, so every word on the
// page stays translated HTML. The real recording and screenshots replace these
// files at the same aspect ratios, so nothing on the page moves.
//
// The outputs are committed to public/placeholders/. This script runs only by
// hand (`node scripts/generate-placeholders.mts`); neither CI nor any package
// script runs it.
//
// It needs the Chromium and ffmpeg that Playwright already installs. ffmpeg is
// looked up in Playwright's browser cache; set FFMPEG_PATH to use another
// binary. Set PLAYWRIGHT_BROWSERS_PATH if the cache is somewhere unusual.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export type Palette = { surface: string; line: string };

export type FrameOptions = {
  width: number;
  height: number;
  stroke: number;
  surface: string;
  line: string;
};

export const MAX_CLIP_BYTES = 51200;

function tokenValue(css: string, name: string): string | undefined {
  const escaped = name.replace(/[-]/g, '\\$&');
  const match = new RegExp(
    `(?:^|[\\s;{])${escaped}\\s*:\\s*([^;}]+?)\\s*[;}]`,
  ).exec(css);
  return match?.[1];
}

export function readPalette(css: string): Palette {
  const surface = tokenValue(css, '--surface');
  const line = tokenValue(css, '--line');
  if (surface === undefined)
    throw new Error('placeholders: --surface not found');
  if (line === undefined) throw new Error('placeholders: --line not found');
  return { surface, line };
}

export function frameSvg({
  width,
  height,
  stroke,
  surface,
  line,
}: FrameOptions): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ` +
    `viewBox="0 0 ${width} ${height}">` +
    `<rect width="${width}" height="${height}" fill="${surface}"/>` +
    `<path d="M0 0L${width} ${height}M${width} 0L0 ${height}" fill="none" ` +
    `stroke="${line}" stroke-width="${stroke}"/>` +
    `</svg>`
  );
}

async function findFfmpeg(): Promise<string> {
  const override = process.env.FFMPEG_PATH;
  if (override) {
    if (!existsSync(override)) {
      throw new Error(`placeholders: FFMPEG_PATH does not exist: ${override}`);
    }
    return override;
  }

  const home = os.homedir();
  const cacheRoot =
    process.env.PLAYWRIGHT_BROWSERS_PATH ??
    (process.platform === 'win32'
      ? path.join(
          process.env.LOCALAPPDATA ?? path.join(home, 'AppData', 'Local'),
          'ms-playwright',
        )
      : process.platform === 'darwin'
        ? path.join(home, 'Library', 'Caches', 'ms-playwright')
        : path.join(home, '.cache', 'ms-playwright'));
  const binary =
    process.platform === 'win32'
      ? 'ffmpeg-win64.exe'
      : process.platform === 'darwin'
        ? 'ffmpeg-mac'
        : 'ffmpeg-linux';

  let entries: string[] = [];
  try {
    entries = await readdir(cacheRoot);
  } catch {
    // handled below with the message that names both ways to fix it
  }
  const found = entries
    .filter((entry) => entry.startsWith('ffmpeg-'))
    .sort()
    .reverse()
    .map((entry) => path.join(cacheRoot, entry, binary))
    .find((candidate) => existsSync(candidate));
  if (found === undefined) {
    throw new Error(
      `placeholders: no ffmpeg found under ${cacheRoot}. Run "pnpm exec playwright install" ` +
        'or set FFMPEG_PATH to an ffmpeg binary with the VP9 encoder.',
    );
  }
  return found;
}

function encodeClip(
  ffmpeg: string,
  frame: Buffer,
  frames: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const args = [
      '-loglevel',
      'error',
      '-f',
      'image2pipe',
      '-framerate',
      '1',
      '-c:v',
      'mjpeg',
      '-i',
      'pipe:0',
      '-c:v',
      'libvpx-vp9',
      '-b:v',
      '20k',
      '-pix_fmt',
      'yuv420p',
      '-an',
      '-t',
      String(frames),
      '-f',
      'webm',
      'pipe:1',
    ];
    const child = spawn(ffmpeg, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => err.push(chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(Buffer.concat(out));
      else {
        reject(
          new Error(
            `placeholders: ffmpeg exited with ${code}: ${Buffer.concat(err).toString().trim()}`,
          ),
        );
      }
    });
    for (let i = 0; i < frames; i += 1) child.stdin.write(frame);
    child.stdin.end();
  });
}

async function main() {
  const css = await readFile('src/app/tokens.css', 'utf8');
  const { surface, line } = readPalette(css);
  const outDir = 'public/placeholders';
  await mkdir(outDir, { recursive: true });

  const ffmpeg = await findFfmpeg();
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch();
  try {
    const render = async (
      width: number,
      height: number,
      stroke: number,
      type: 'png' | 'jpeg',
    ) => {
      const page = await browser.newPage({ viewport: { width, height } });
      try {
        const svg = frameSvg({ width, height, stroke, surface, line });
        await page.setContent(
          `<!doctype html><body style="margin:0">${svg}</body>`,
        );
        return await page.screenshot({
          type,
          ...(type === 'jpeg' ? { quality: 95 } : {}),
        });
      } finally {
        await page.close();
      }
    };

    await writeFile(
      path.join(outDir, 'poster.png'),
      await render(1280, 720, 4, 'png'),
    );
    await writeFile(
      path.join(outDir, 'watchlist.png'),
      await render(800, 600, 6, 'png'),
    );
    await writeFile(
      path.join(outDir, 'history.png'),
      await render(800, 600, 6, 'png'),
    );

    const clip = await encodeClip(ffmpeg, await render(640, 360, 4, 'jpeg'), 3);
    if (clip.length > MAX_CLIP_BYTES) {
      throw new Error(
        `placeholders: clip is ${clip.length} bytes, over the ${MAX_CLIP_BYTES} limit`,
      );
    }
    await writeFile(path.join(outDir, 'demo.webm'), clip);
  } finally {
    await browser.close();
  }

  for (const name of [
    'poster.png',
    'demo.webm',
    'watchlist.png',
    'history.png',
  ]) {
    const { size } = await stat(path.join(outDir, name));
    console.log(`placeholders: ${name} (${size} bytes)`);
  }
  console.log(`placeholders: ffmpeg ${ffmpeg}`);
}

if (import.meta.filename === path.resolve(process.argv[1] ?? '')) {
  try {
    await main();
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}

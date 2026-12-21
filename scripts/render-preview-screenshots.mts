// Draws the link preview image a second way, for the owner to compare. The
// build-time render (next/og, src/app/[locale]/opengraph-image.tsx) and this
// one use the same layout function, src/lib/preview-image.ts, so the text, the
// boxes and the ring geometry are identical; only the renderer differs. This
// one is the real woff2 font and the real CSS sheen in a Chromium page.
//
// It writes into the git-ignored folder .preview-compare/:
//   en-screenshot.png, es-screenshot.png     the HTML page, screenshot at 1200x630
//   en-satori.png, es-satori.png             the build-time image, downloaded
//   en-side-by-side.png, es-side-by-side.png both, with a caption row
//
// It runs only by hand (`node scripts/render-preview-screenshots.mts`); neither
// CI nor any package script runs it. It needs the font files in src/fonts (run
// `pnpm fonts`) and a production build for the build-time image (`pnpm build`).
//
// Options:
//   --base <url>   read the build-time image from a server that is already up;
//                  without it, `next start` runs on a free port and is stopped
//                  afterwards
// Set PW_WS_ENDPOINT to take the screenshots in the Linux Playwright image
// (see "Browser tests on Linux" in the README); without it, a local Chromium
// is used.
//
// When the page has no og:image (no build-time image exists), the side-by-side
// shows the screenshot alone with a caption saying so.

import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { chromium, type Browser } from '@playwright/test';
import { renderToStaticMarkup } from 'react-dom/server';
import { PALETTE } from '../src/lib/palette.ts';
import {
  PREVIEW_FONT,
  PREVIEW_SIZE,
  previewLayout,
} from '../src/lib/preview-image.ts';

const repoRoot = path.resolve(import.meta.dirname, '..');
const outDir = path.join(repoRoot, '.preview-compare');
const LOCALES = ['en', 'es'] as const;
type Locale = (typeof LOCALES)[number];

export type PreviewText = { name: string; headline: string; tag: string };

// The page that is screenshotted: the shared layout, the woff2 font as a data
// URL, and nothing else. The sheen is the same three style keys as the build.
export function previewHtml(
  text: PreviewText,
  locale: Locale,
  woff2: Uint8Array,
): string {
  const markup = renderToStaticMarkup(
    previewLayout(text, { rings: true, sheen: true, locale }),
  );
  const face = `@font-face { font-family: ${PREVIEW_FONT}; font-weight: 600; font-style: normal; src: url(data:font/woff2;base64,${Buffer.from(woff2).toString('base64')}) format('woff2'); }`;
  return `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><style>
${face}
html, body { margin: 0; padding: 0; background: ${PALETTE.bg}; }
body { width: ${PREVIEW_SIZE.width}px; height: ${PREVIEW_SIZE.height}px; overflow: hidden; font-synthesis: none; }
</style></head><body>${markup}</body></html>`;
}

export type SideBySideCell = { caption: string; png: Uint8Array };

// Two renderings side by side (or one alone), each over a caption naming it.
export function sideBySideHtml(cells: SideBySideCell[]): string {
  const figures = cells
    .map(
      ({ caption, png }) =>
        `<figure><img width="${PREVIEW_SIZE.width}" height="${PREVIEW_SIZE.height}" alt="" src="data:image/png;base64,${Buffer.from(png).toString('base64')}"><figcaption>${caption}</figcaption></figure>`,
    )
    .join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
html, body { margin: 0; background: #111; }
body { display: flex; width: ${PREVIEW_SIZE.width * cells.length}px; }
figure { margin: 0; width: ${PREVIEW_SIZE.width}px; }
img { display: block; }
figcaption { height: 72px; box-sizing: border-box; padding: 20px 24px; font: 600 26px/32px system-ui, sans-serif; color: #ece3de; background: #111; }
</style></head><body>${figures}</body></html>`;
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    });
  });
}

async function waitFor(url: string, child: ChildProcess): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (child.exitCode !== null) {
      throw new Error('next start exited before it was ready');
    }
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Nothing answered at ${url} after 30 seconds`);
}

// The build-time image of one page, or null when the page links none.
async function downloadSatori(
  base: string,
  locale: Locale,
): Promise<Uint8Array | null> {
  const html = await (await fetch(`${base}/${locale}`)).text();
  const match = html.match(/<meta property="og:image" content="([^"]+)"/);
  if (!match) return null;
  // The tag holds the public origin; the file is read from the server at hand.
  const link = new URL(match[1]!.replaceAll('&amp;', '&'));
  const response = await fetch(`${base}${link.pathname}${link.search}`);
  if (!response.ok) {
    throw new Error(`${link.pathname} answered HTTP ${response.status}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

async function openBrowser(): Promise<{ browser: Browser; where: string }> {
  const endpoint = process.env.PW_WS_ENDPOINT;
  if (endpoint) {
    return { browser: await chromium.connect(endpoint), where: 'Linux image' };
  }
  return { browser: await chromium.launch(), where: 'local Chromium' };
}

async function main() {
  const baseFlag = process.argv.indexOf('--base');
  const givenBase = baseFlag > -1 ? process.argv[baseFlag + 1] : undefined;

  const woff2 = await readFile(
    path.join(repoRoot, 'src', 'fonts', 'Chillax-Semibold.woff2'),
  ).catch(() => {
    throw new Error(
      'Missing Chillax-Semibold.woff2 in src/fonts. Run "pnpm fonts" first; the files are licensed and never committed.',
    );
  });
  await mkdir(outDir, { recursive: true });

  const messages = Object.fromEntries(
    await Promise.all(
      LOCALES.map(
        async (locale) =>
          [
            locale,
            JSON.parse(
              await readFile(
                path.join(repoRoot, 'src', 'messages', `${locale}.json`),
                'utf8',
              ),
            ).Hero as PreviewText,
          ] as const,
      ),
    ),
  ) as Record<Locale, PreviewText>;

  // 1. The HTML screenshots.
  const { browser, where } = await openBrowser();
  const screenshots = {} as Record<Locale, Uint8Array>;
  const satori = {} as Record<Locale, Uint8Array | null>;
  try {
    const page = await browser.newPage({ viewport: { ...PREVIEW_SIZE } });
    for (const locale of LOCALES) {
      const { name, headline, tag } = messages[locale];
      await page.setContent(
        previewHtml({ name, headline, tag }, locale, woff2),
      );
      await page.evaluate(async () => {
        await document.fonts.load('600 40px Chillax', 'Ag');
        if (!document.fonts.check('600 40px Chillax', 'Ag')) {
          throw new Error('Chillax did not load');
        }
      });
      screenshots[locale] = await page.screenshot({
        clip: { x: 0, y: 0, ...PREVIEW_SIZE },
      });
      await writeFile(
        path.join(outDir, `${locale}-screenshot.png`),
        screenshots[locale],
      );
    }
    console.log(`screenshots taken in the ${where}`);

    // 2. The build-time image, from a running server.
    let server: ChildProcess | undefined;
    let base = givenBase;
    try {
      if (!base) {
        const port = await freePort();
        server = spawn(
          process.execPath,
          [
            path.join(repoRoot, 'node_modules', 'next', 'dist', 'bin', 'next'),
            'start',
            '-p',
            String(port),
          ],
          { cwd: repoRoot, stdio: 'ignore' },
        );
        base = `http://127.0.0.1:${port}`;
        await waitFor(`${base}/en`, server);
      }
      for (const locale of LOCALES) {
        satori[locale] = await downloadSatori(base, locale);
        const png = satori[locale];
        if (png) {
          await writeFile(path.join(outDir, `${locale}-satori.png`), png);
        }
      }
    } finally {
      server?.kill();
    }

    // 3. The side-by-sides.
    for (const locale of LOCALES) {
      const built = satori[locale];
      const cells: SideBySideCell[] = built
        ? [
            {
              caption: 'Satori (next/og), built from the message files',
              png: built,
            },
            {
              caption: 'HTML screenshot (woff2 font, CSS sheen)',
              png: screenshots[locale],
            },
          ]
        : [
            {
              caption:
                'HTML screenshot only: the build-time render is not available without the TTF or OTF font file',
              png: screenshots[locale],
            },
          ];
      const sheet = await browser.newPage({
        viewport: {
          width: PREVIEW_SIZE.width * cells.length,
          height: PREVIEW_SIZE.height + 72,
        },
      });
      await sheet.setContent(sideBySideHtml(cells));
      await sheet.screenshot({
        path: path.join(outDir, `${locale}-side-by-side.png`),
      });
      await sheet.close();
    }
  } finally {
    await browser.close();
  }
  console.log(`wrote ${path.relative(repoRoot, outDir)}/`);
}

if (import.meta.filename === path.resolve(process.argv[1] ?? '')) {
  try {
    await main();
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}

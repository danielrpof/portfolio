// Measures the text of the link preview image in the Linux Playwright image,
// where text renders about 5% wider than on Windows, so a headline that fits
// there fits in CI and on a developer machine alike. It checks two things for
// each language:
//   - the headline (Chillax 600, 40px, -0.6px tracking, 680px box) wraps to at
//     most 2 lines, as laid out and with every word 5% wider;
//   - each word of the name (148px, -3px tracking) is narrow enough that the
//     widest one, 5% wider, is at most 1,000px, and the name has at most 2 words.
//
// Measuring needs the font file in src/fonts (run `pnpm fonts`) and a browser
// server from the image (see "Browser tests on Linux" in the README):
//   PW_WS_ENDPOINT=ws://127.0.0.1:3999/ node scripts/measure-preview-text.mts
// It connects only to that endpoint and fails when it is unset or unreachable;
// it never launches a local browser. The result and the remote browser's user
// agent go to .preview-compare/measurements.json (git-ignored).
//
//   node scripts/measure-preview-text.mts --check .preview-compare/measurements.json
// reads only that file, prints the numbers and exits non-zero when a limit is
// broken or the recorded user agent is not a Linux browser.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { PREVIEW_BOXES, PREVIEW_FONT } from '../src/lib/preview-image.ts';
import { splitName } from '../src/lib/split-name.ts';

const repoRoot = path.resolve(import.meta.dirname, '..');
const outFile = path.join(repoRoot, '.preview-compare', 'measurements.json');
const LOCALES = ['en', 'es'] as const;
type Locale = (typeof LOCALES)[number];

// The 5% that Linux text can be wider than the measured browser.
const WIDTH_FACTOR = 1.05;
export const LIMITS = {
  headlineLines: 2,
  nameWordWidth: 1000,
  nameWords: 2,
} as const;

export type LocaleMeasurement = {
  headline: {
    text: string;
    lines: number;
    linesWithFactor: number;
    lineTexts: string[];
    lineTextsWithFactor: string[];
  };
  name: {
    words: { text: string; width: number; widthWithFactor: number }[];
    widest: number;
    widestWithFactor: number;
  };
};

export type Measurements = {
  userAgent: string;
  measuredAt: string;
  factor: number;
  limits: typeof LIMITS;
  locales: Record<Locale, LocaleMeasurement>;
};

// The reasons a measurement breaks the limits; empty when it passes.
export function checkMeasurements(data: Measurements): string[] {
  const problems: string[] = [];
  if (!/Linux/.test(data.userAgent ?? '')) {
    problems.push(
      `measured in a browser that is not Linux (user agent: ${JSON.stringify(data.userAgent ?? '')})`,
    );
  }
  for (const locale of LOCALES) {
    const measured = data.locales?.[locale];
    if (!measured) {
      problems.push(`${locale}: no measurement recorded`);
      continue;
    }
    const { headline, name } = measured;
    if (headline.lines > LIMITS.headlineLines) {
      problems.push(`${locale}: the headline wraps to ${headline.lines} lines`);
    }
    if (headline.linesWithFactor > LIMITS.headlineLines) {
      problems.push(
        `${locale}: the headline wraps to ${headline.linesWithFactor} lines with every word ${Math.round((data.factor - 1) * 100)}% wider`,
      );
    }
    if (name.words.length > LIMITS.nameWords) {
      problems.push(`${locale}: the name has ${name.words.length} words`);
    }
    if (name.widestWithFactor > LIMITS.nameWordWidth) {
      problems.push(
        `${locale}: the widest name word is ${name.widestWithFactor}px with the factor, over ${LIMITS.nameWordWidth}px`,
      );
    }
  }
  return problems;
}

function describe(data: Measurements): string {
  const rows = LOCALES.map((locale) => {
    const { headline, name } = data.locales[locale];
    return [
      `${locale} headline: ${headline.lines} lines (${headline.lineTexts.map((line) => JSON.stringify(line)).join(' / ')}); with factor ${data.factor}: ${headline.linesWithFactor} lines`,
      `${locale} name: ${name.words.map((word) => `${word.text} ${word.width}px (${word.widthWithFactor}px)`).join(', ')}; widest with factor ${name.widestWithFactor}px`,
    ].join('\n');
  });
  return [`user agent: ${data.userAgent}`, ...rows].join('\n');
}

async function check(file: string) {
  const data = JSON.parse(await readFile(file, 'utf8')) as Measurements;
  console.log(describe(data));
  const problems = checkMeasurements(data);
  for (const problem of problems) console.error(`FAIL: ${problem}`);
  if (problems.length > 0) process.exitCode = 1;
  else console.log('preview text fits');
}

async function measure() {
  const endpoint = process.env.PW_WS_ENDPOINT;
  if (!endpoint) {
    throw new Error(
      'Set PW_WS_ENDPOINT to a browser server from the Linux Playwright image: the widths must be measured where CI renders text. See "Browser tests on Linux" in the README.',
    );
  }
  const font = await readFile(
    path.join(repoRoot, 'src', 'fonts', 'Chillax-Semibold.woff2'),
  ).catch(() => {
    throw new Error(
      'Missing Chillax-Semibold.woff2 in src/fonts. Run "pnpm fonts" first; the files are licensed and never committed.',
    );
  });

  const texts = {} as Record<Locale, { headline: string; nameWords: string[] }>;
  for (const locale of LOCALES) {
    const { Hero } = JSON.parse(
      await readFile(
        path.join(repoRoot, 'src', 'messages', `${locale}.json`),
        'utf8',
      ),
    ) as { Hero: { name: string; headline: string } };
    texts[locale] = {
      headline: Hero.headline,
      nameWords: splitName(Hero.name, locale).map((word) => word.text),
    };
  }

  const browser = await chromium.connect(endpoint, { timeout: 10_000 });
  try {
    const page = await browser.newPage();
    const userAgent = await page.evaluate(() => navigator.userAgent);
    const css = `@font-face { font-family: ${PREVIEW_FONT}; font-weight: 600; src: url(data:font/woff2;base64,${font.toString('base64')}) format('woff2'); }
body { margin: 0; font-family: ${PREVIEW_FONT}; font-weight: 600; font-synthesis: none; }`;
    await page.setContent(`<!doctype html><style>${css}</style><body>x</body>`);

    const locales = await page.evaluate(
      async ({ texts, boxes, family, factor }) => {
        await document.fonts.load(`600 40px ${family}`, 'Ag');
        if (!document.fonts.check(`600 40px ${family}`, 'Ag')) {
          throw new Error(`Font ${family} did not load`);
        }

        // Lays the text out in a box; each word is an inline-block, optionally
        // forced to `scale` times its natural width. Returns the text of each
        // line, found from the top edge of each word.
        function layout(
          text: string,
          box: typeof boxes.headline,
          scale: number,
        ): string[] {
          const host = document.createElement('div');
          host.style.cssText = `width:${box.w}px;font-size:${box.fontSize}px;line-height:${box.lineHeight}px;letter-spacing:${box.letterSpacing}px;`;
          document.body.append(host);
          const words = text.split(' ').map((word, index) => {
            const span = document.createElement('span');
            span.style.cssText = 'display:inline-block;white-space:nowrap;';
            span.textContent = word;
            host.append(index === 0 ? '' : ' ', span);
            return span;
          });
          if (scale !== 1) {
            for (const span of words) {
              span.style.width = `${span.getBoundingClientRect().width * scale}px`;
            }
          }
          const lines: string[][] = [];
          let lastTop = Number.NEGATIVE_INFINITY;
          for (const span of words) {
            const top = Math.round(span.getBoundingClientRect().top);
            if (top > lastTop + 1) lines.push([]);
            lastTop = top;
            lines[lines.length - 1]!.push(span.textContent ?? '');
          }
          host.remove();
          return lines.map((line) => line.join(' '));
        }

        function wordWidth(word: string, box: typeof boxes.name): number {
          const span = document.createElement('span');
          span.style.cssText = `display:inline-block;white-space:nowrap;font-size:${box.fontSize}px;line-height:${box.lineHeight}px;letter-spacing:${box.letterSpacing}px;`;
          span.textContent = word;
          document.body.append(span);
          const width = span.getBoundingClientRect().width;
          span.remove();
          return width;
        }

        const round = (value: number) => Math.round(value * 100) / 100;
        const out: Record<string, unknown> = {};
        for (const [locale, text] of Object.entries(texts)) {
          const plain = layout(text.headline, boxes.headline, 1);
          const wider = layout(text.headline, boxes.headline, factor);
          const words = text.nameWords.map((word) => {
            const width = wordWidth(word, boxes.name);
            return {
              text: word,
              width: round(width),
              widthWithFactor: round(width * factor),
            };
          });
          out[locale] = {
            headline: {
              text: text.headline,
              lines: plain.length,
              linesWithFactor: wider.length,
              lineTexts: plain,
              lineTextsWithFactor: wider,
            },
            name: {
              words,
              widest: Math.max(...words.map((word) => word.width)),
              widestWithFactor: Math.max(
                ...words.map((word) => word.widthWithFactor),
              ),
            },
          };
        }
        return out;
      },
      {
        texts,
        boxes: PREVIEW_BOXES,
        family: PREVIEW_FONT,
        factor: WIDTH_FACTOR,
      },
    );

    const data: Measurements = {
      userAgent,
      measuredAt: new Date().toISOString(),
      factor: WIDTH_FACTOR,
      limits: LIMITS,
      locales: locales as Record<Locale, LocaleMeasurement>,
    };
    await mkdir(path.dirname(outFile), { recursive: true });
    await writeFile(outFile, `${JSON.stringify(data, null, 2)}\n`);
    console.log(describe(data));
    console.log(`wrote ${path.relative(repoRoot, outFile)}`);
  } finally {
    await browser.close();
  }
}

if (import.meta.filename === path.resolve(process.argv[1] ?? '')) {
  try {
    const checkFlag = process.argv.indexOf('--check');
    if (checkFlag > -1) {
      const file = process.argv[checkFlag + 1];
      if (!file) throw new Error('Usage: --check <measurements.json>');
      await check(file);
    } else {
      await measure();
    }
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}

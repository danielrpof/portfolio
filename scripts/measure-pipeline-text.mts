// Measures the text of the CI pipeline drawing and writes src/lib/pipeline-widths.ts.
//
// The drawing is generated on the server, which has no font engine, so every
// label's width comes from a committed table. The set of labels is closed: the
// job ids of the checked job graph, the three stage labels the drawing carries,
// its PR label and its two gate captions, in both languages. This script
// measures that set in the browser of the Linux Playwright image, where text
// renders about 5% wider than on Windows, so a drawing that fits there fits in
// CI and on a developer machine alike.
//
// It needs the two licensed font files in src/fonts (run `pnpm fonts`) and a
// browser server from the image (see "Browser tests on Linux" in the README):
//   PW_WS_ENDPOINT=ws://127.0.0.1:3999/ node scripts/measure-pipeline-text.mts
// then format the result with Prettier. Run it again after changing a job, a
// stage label or a gate caption.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { pipelineGraph } from '../src/lib/pipeline-graph.ts';

const repoRoot = path.resolve(import.meta.dirname, '..');
const fontDir = path.join(repoRoot, 'src', 'fonts');
const messagesDir = path.join(repoRoot, 'src', 'messages');
const outFile = path.join(repoRoot, 'src', 'lib', 'pipeline-widths.ts');

const SIZE = 14;
const locales = ['en', 'es'] as const;

// Each style is one font as the drawing sets it: stage labels in the heading
// face, job labels and captions in the body face, the end pill in the body
// face at 600.
const styles = {
  stage: { family: 'MeasureChillax', weight: 600 },
  job: { family: 'MeasureSatoshi', weight: 400 },
  end: { family: 'MeasureSatoshi', weight: 600 },
} as const;
type Style = keyof typeof styles;

type Messages = {
  CaseStudy: {
    pipeline: {
      stages: { checks: string; security: string; db: string };
      prDrawing: string;
      gates: { release: string; deploy: string };
    };
  };
};

async function readMessages(locale: string): Promise<Messages> {
  const file = path.join(messagesDir, `${locale}.json`);
  return JSON.parse(await readFile(file, 'utf8')) as Messages;
}

// The closed label set, per style, in a stable order.
async function labelSet(): Promise<Record<Style, string[]>> {
  const set: Record<Style, Set<string>> = {
    stage: new Set(),
    job: new Set(),
    end: new Set(),
  };
  for (const job of pipelineGraph.jobs) {
    set.job.add(job.id);
    if (job.id === 'deploy') set.end.add(job.id);
  }
  for (const locale of locales) {
    const { pipeline } = (await readMessages(locale)).CaseStudy;
    set.stage.add(pipeline.stages.checks);
    set.stage.add(pipeline.stages.security);
    set.stage.add(pipeline.stages.db);
    set.job.add(pipeline.prDrawing);
    for (const gate of [pipeline.gates.release, pipeline.gates.deploy]) {
      for (const line of gate.split('\n')) set.job.add(line);
    }
  }
  return {
    stage: [...set.stage].sort(),
    job: [...set.job].sort(),
    end: [...set.end].sort(),
  };
}

async function fontFace(
  family: string,
  file: string,
  weight: string,
): Promise<string> {
  const data = await readFile(path.join(fontDir, file)).catch(() => {
    throw new Error(
      `Missing ${file} in src/fonts. Run "pnpm fonts" first; the files are licensed and never committed.`,
    );
  });
  return `@font-face { font-family: ${family}; font-weight: ${weight}; src: url(data:font/woff2;base64,${data.toString('base64')}) format('woff2'); }`;
}

async function main() {
  const endpoint = process.env.PW_WS_ENDPOINT;
  if (!endpoint) {
    throw new Error(
      'Set PW_WS_ENDPOINT to a browser server from the Linux Playwright image: the widths must be measured where CI renders text. See "Browser tests on Linux" in the README.',
    );
  }

  const css = [
    await fontFace('MeasureChillax', 'Chillax-Semibold.woff2', '600'),
    await fontFace('MeasureSatoshi', 'Satoshi-Variable.woff2', '300 900'),
  ].join('\n');
  const labels = await labelSet();

  const browser = await chromium.connect(endpoint);
  try {
    const page = await browser.newPage();
    await page.setContent(`<!doctype html><style>${css}</style><body>x</body>`);
    const widths = await page.evaluate(
      async ({ labels, styles, size }) => {
        for (const { family, weight } of Object.values(styles)) {
          await document.fonts.load(`${weight} ${size}px ${family}`, 'Ag');
        }
        for (const { family, weight } of Object.values(styles)) {
          if (!document.fonts.check(`${weight} ${size}px ${family}`, 'Ag')) {
            throw new Error(`Font ${family} ${weight} did not load`);
          }
        }
        const ctx = document.createElement('canvas').getContext('2d')!;
        const out: Record<string, Record<string, number>> = {};
        for (const [style, texts] of Object.entries(labels)) {
          const { family, weight } = styles[style as keyof typeof styles];
          ctx.font = `${weight} ${size}px ${family}`;
          out[style] = {};
          for (const text of texts) {
            out[style][text] =
              Math.round(ctx.measureText(text).width * 100) / 100;
          }
        }
        return out;
      },
      { labels, styles, size: SIZE },
    );

    const body = (Object.keys(styles) as Style[])
      .map((style) => {
        const rows = labels[style]
          .map((text) => `    ${JSON.stringify(text)}: ${widths[style][text]},`)
          .join('\n');
        return `  ${style}: {\n${rows}\n  },`;
      })
      .join('\n');

    await writeFile(
      outFile,
      `// Generated by scripts/measure-pipeline-text.mts in the Linux Playwright
// image, with the site's two font files at ${SIZE}px. Do not edit by hand: after
// changing a job, a stage label or a gate caption, rerun the script (see
// "Browser tests on Linux" in the README) and format the result with Prettier.
//
// Widths are in the drawing's own units, keyed by style and text. The layout
// throws on a label this table lacks, so a change without re-measuring fails
// the tests and the build.

export const textWidths = {
${body}
} as const;
`,
    );
    const count = Object.values(widths).reduce(
      (sum, byText) => sum + Object.keys(byText).length,
      0,
    );
    console.log(
      `measured ${count} labels, wrote ${path.relative(repoRoot, outFile)}`,
    );
  } finally {
    await browser.close();
  }
}

if (import.meta.filename === path.resolve(process.argv[1] ?? '')) {
  try {
    await main();
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}

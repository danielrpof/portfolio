// The owner's tool for approving the interface text. Run it by hand; neither CI
// nor any package script runs it.
//
//   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/ui-strings.mts hash
//   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/ui-strings.mts review [--out path]
//
// `hash` prints the current hash of each language's message file and whether it
// equals the hash recorded in the site config as the sign-off. `review` prints
// every message key with its English and Spanish text side by side, the copy
// markers still in the code, and the same hash lines; with `--out` it writes
// that Markdown to a file instead. To sign off a language, copy its hash into
// `uiStringsSignedOff` in `src/lib/site-config.ts`.

import {
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { siteConfig } from '../src/lib/site-config.ts';
import { canonicalHash } from '../src/lib/ui-signoff.ts';

export type Locale = 'en' | 'es';
export type Hashes = Record<Locale, string>;
export type SignedOff = Record<Locale, string | null>;

export const LOCALES: readonly Locale[] = ['en', 'es'];

const LANGUAGE_NAME: Record<Locale, string> = {
  en: 'English',
  es: 'Spanish',
};

// One line per language: the current hash and where it stands against the
// recorded sign-off.
export function hashLines({
  hashes,
  signedOff,
}: {
  hashes: Hashes;
  signedOff: SignedOff;
}): string[] {
  return LOCALES.map((locale) => {
    const recorded = signedOff[locale];
    const state =
      recorded === null
        ? 'not signed off'
        : recorded === hashes[locale]
          ? 'matches the recorded sign-off'
          : 'differs from the recorded sign-off';
    return `${LANGUAGE_NAME[locale]}: ${hashes[locale]} (${state})`;
  });
}

const ROOT = fileURLToPath(new URL('..', import.meta.url));

function readMessages(locale: Locale): Record<string, unknown> {
  const file = path.join(ROOT, 'src', 'messages', `${locale}.json`);
  return JSON.parse(readFileSync(file, 'utf8'));
}

// Every string in a message object as a dotted key and its text, in source
// order. Nested objects add a level to the key.
export function flattenMessages(
  messages: Record<string, unknown>,
  prefix = '',
): [string, string][] {
  const entries: [string, string][] = [];
  for (const [key, value] of Object.entries(messages)) {
    const name = prefix === '' ? key : `${prefix}.${key}`;
    if (value !== null && typeof value === 'object') {
      entries.push(...flattenMessages(value as Record<string, unknown>, name));
    } else {
      entries.push([name, String(value)]);
    }
  }
  return entries;
}

export type Marker = { file: string; line: number };

// Where the code still marks copy as a stand-in: a `data-placeholder` attribute
// or a section whose intro is flagged as one. The line is 1-based.
export function findMarkers(
  files: readonly { file: string; text: string }[],
): Marker[] {
  const markers: Marker[] = [];
  for (const { file, text } of files) {
    text.split(/\r?\n/).forEach((lineText, index) => {
      if (
        lineText.includes('data-placeholder') ||
        lineText.includes('placeholderIntro: true')
      ) {
        markers.push({ file, line: index + 1 });
      }
    });
  }
  return markers;
}

const MISSING = 'MISSING';

// A table cell: pipes escaped and line breaks flattened to spaces.
function cell(text: string): string {
  return text.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
}

// The review document: one table row per English key with the Spanish text
// beside it (a key one language lacks shows MISSING), then the copy markers
// still in the code, then the hash lines.
export function reviewMarkdown({
  en,
  es,
  hashes,
  signedOff,
  markers,
}: {
  en: Record<string, unknown>;
  es: Record<string, unknown>;
  hashes: Hashes;
  signedOff: SignedOff;
  markers: readonly Marker[];
}): string {
  const enEntries = flattenMessages(en);
  const esMap = new Map(flattenMessages(es));
  const enKeys = new Set(enEntries.map(([key]) => key));
  const rows = enEntries.map(
    ([key, text]) =>
      `| ${cell(key)} | ${cell(text)} | ${cell(esMap.get(key) ?? MISSING)} |`,
  );
  for (const [key, text] of esMap) {
    if (!enKeys.has(key)) {
      rows.push(`| ${cell(key)} | ${MISSING} | ${cell(text)} |`);
    }
  }

  const markerLines =
    markers.length === 0
      ? ['No copy markers are left in the code.']
      : markers.map(({ file, line }) => `- ${file}:${line}`);

  return [
    '# UI strings, side by side',
    '',
    '| Key | EN | ES |',
    '| --- | --- | --- |',
    ...rows,
    '',
    '## Copy markers still in the code',
    '',
    ...markerLines,
    '',
    '## Hashes',
    '',
    ...hashLines({ hashes, signedOff }),
    '',
  ].join('\n');
}

function sourceFiles(dir: string): { file: string; text: string }[] {
  const files: { file: string; text: string }[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...sourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name)) {
      files.push({
        file: path.relative(ROOT, full).split(path.sep).join('/'),
        text: readFileSync(full, 'utf8'),
      });
    }
  }
  return files;
}

function currentHashes(): Hashes {
  return {
    en: canonicalHash(readMessages('en')),
    es: canonicalHash(readMessages('es')),
  };
}

const USAGE = 'Usage: node scripts/ui-strings.mts hash | review [--out path]';

export function run(args: readonly string[]): {
  lines: string[];
  exitCode: 0 | 1;
} {
  const [command, ...rest] = args;
  if (command === 'hash' && rest.length === 0) {
    return {
      lines: hashLines({
        hashes: currentHashes(),
        signedOff: siteConfig.uiStringsSignedOff,
      }),
      exitCode: 0,
    };
  }
  if (command === 'review') {
    const outIndex = rest.indexOf('--out');
    const target = outIndex === -1 ? undefined : rest[outIndex + 1];
    if (
      (outIndex === -1 && rest.length > 0) ||
      (outIndex !== -1 && (target === undefined || rest.length !== 2))
    ) {
      return { lines: [USAGE], exitCode: 1 };
    }
    const markdown = reviewMarkdown({
      en: readMessages('en'),
      es: readMessages('es'),
      hashes: currentHashes(),
      signedOff: siteConfig.uiStringsSignedOff,
      markers: findMarkers(sourceFiles(path.join(ROOT, 'src'))),
    });
    if (target === undefined) return { lines: [markdown], exitCode: 0 };
    writeFileSync(target, markdown);
    return { lines: [`Wrote ${target}`], exitCode: 0 };
  }
  return { lines: [USAGE], exitCode: 1 };
}

function main(): void {
  const { lines, exitCode } = run(process.argv.slice(2));
  for (const line of lines) {
    if (exitCode === 0) console.log(line);
    else console.error(line);
  }
  process.exitCode = exitCode;
}

// True only when this file is the script node was started with. Both sides are
// resolved to their real paths, so a symlinked checkout still runs.
function isEntryPoint(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return (
      realpathSync.native(entry) ===
      realpathSync.native(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  main();
}

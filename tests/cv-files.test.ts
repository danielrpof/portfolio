// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { siteConfig } from '../src/lib/site-config.ts';

// The CV files are public, and a committed file stays in the history for good.
// Anything the export tool wrote about its author has to be gone from the bytes
// themselves, so these checks read the raw file rather than ask a PDF library.
const BANNED_MARKERS = [
  '/Author',
  '/Creator',
  '/Producer',
  '/Title',
  '/Subject',
  '/Keywords',
  '<x:xmpmeta',
  '/Metadata',
  '/ObjStm',
];

function readCv(publicPath: string): Buffer {
  return readFileSync(new URL(`../public${publicPath}`, import.meta.url));
}

describe.each(Object.entries(siteConfig.cv))('the %s CV', (_lang, path) => {
  const bytes = readCv(path);
  // latin1 maps every byte to one character, so a byte scan cannot be fooled
  // by a multi-byte sequence.
  const text = bytes.toString('latin1');

  it('is a PDF with a header and a trailer', () => {
    expect(text.startsWith('%PDF-')).toBe(true);
    expect(text).toMatch(/%%EOF\s*$/);
  });

  it.each(BANNED_MARKERS)('does not contain %s', (marker) => {
    expect(text).not.toContain(marker);
  });
});

it('ships a different file for each language', () => {
  expect(readCv(siteConfig.cv.en).equals(readCv(siteConfig.cv.es))).toBe(false);
});

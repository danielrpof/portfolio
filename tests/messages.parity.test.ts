// @vitest-environment node
import { isStructurallySame, parse } from '@formatjs/icu-messageformat-parser';
import { describe, expect, it } from 'vitest';
import en from '@/messages/en.json';
import es from '@/messages/es.json';

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out[path] = value;
    else Object.assign(out, flatten(value, path));
  }
  return out;
}

// Sorted, so a different key order between the files is not a difference.
function keyDiff(a: Record<string, string>, b: Record<string, string>) {
  const missing = Object.keys(a)
    .filter((k) => !(k in b))
    .sort();
  const extra = Object.keys(b)
    .filter((k) => !(k in a))
    .sort();
  return { missing, extra };
}

const flatEn = flatten(en);
const flatEs = flatten(es);

describe('message files', () => {
  it('have the same key set in both directions', () => {
    const { missing, extra } = keyDiff(flatEn, flatEs);
    expect(
      missing,
      `keys in en.json but missing from es.json: ${missing.join(', ')}`,
    ).toEqual([]);
    expect(
      extra,
      `keys in es.json but missing from en.json: ${extra.join(', ')}`,
    ).toEqual([]);
  });

  it('use the same ICU arguments and rich-text tags for every key', () => {
    for (const key of Object.keys(flatEn).filter((k) => k in flatEs)) {
      const result = isStructurallySame(parse(flatEn[key]), parse(flatEs[key]));
      expect(
        result.success,
        `${key}: ${result.error?.message ?? 'ICU structure differs'}`,
      ).toBe(true);
    }
  });

  it('have no empty or whitespace-only value in either locale', () => {
    for (const [locale, flat] of [
      ['en', flatEn],
      ['es', flatEs],
    ] as const) {
      for (const [key, value] of Object.entries(flat)) {
        expect(value.trim(), `${locale}.json: ${key} is empty`).not.toBe('');
      }
    }
  });

  it('hold no link address in either locale', () => {
    for (const [locale, flat] of [
      ['en', flatEn],
      ['es', flatEs],
    ] as const) {
      for (const [key, value] of Object.entries(flat)) {
        expect(value, `${locale}.json: ${key} contains a link`).not.toContain(
          'http',
        );
      }
    }
  });
});

describe('parity helpers', () => {
  it('flatten nested keys into dotted paths', () => {
    expect(flatten({ A: { b: 'x', c: { d: 'y' } } })).toEqual({
      'A.b': 'x',
      'A.c.d': 'y',
    });
  });

  it('ignore key order and report only missing or extra keys', () => {
    const a = flatten({ A: { x: '1', y: '2' } });
    const reordered = flatten({ A: { y: '2', x: '1' } });
    expect(keyDiff(a, reordered)).toEqual({ missing: [], extra: [] });
    expect(keyDiff(a, flatten({ A: { x: '1', z: '3' } }))).toEqual({
      missing: ['A.y'],
      extra: ['A.z'],
    });
  });
});

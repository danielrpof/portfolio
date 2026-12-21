// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  findMarkers,
  flattenMessages,
  hashLines,
  reviewMarkdown,
  run,
} from '../scripts/ui-strings.mts';

const hashes = { en: 'aaa', es: 'bbb' };
const unsigned: { en: string | null; es: string | null } = {
  en: null,
  es: null,
};

describe('flattenMessages', () => {
  it('returns dotted keys and their text in source order', () => {
    expect(flattenMessages({ a: { b: 'x', c: { d: 'y' } }, e: 'z' })).toEqual([
      ['a.b', 'x'],
      ['a.c.d', 'y'],
      ['e', 'z'],
    ]);
  });

  it('returns nothing for an empty object', () => {
    expect(flattenMessages({})).toEqual([]);
  });
});

describe('reviewMarkdown', () => {
  const build = (
    en: Record<string, unknown>,
    es: Record<string, unknown>,
    signedOff = unsigned,
  ) => reviewMarkdown({ en, es, hashes, signedOff, markers: [] });

  it('builds one row per English key with the Spanish value beside it', () => {
    const text = build(
      { Hero: { headline: 'Hi' }, b: 'Two' },
      {
        Hero: { headline: 'Hola' },
        b: 'Dos',
      },
    );
    expect(text).toContain('| Key | EN | ES |');
    expect(text).toContain('| Hero.headline | Hi | Hola |');
    expect(text).toContain('| b | Two | Dos |');
    expect(text.indexOf('| Hero.headline |')).toBeLessThan(
      text.indexOf('| b |'),
    );
  });

  it('escapes pipes and flattens newlines so a value cannot break the table', () => {
    const text = build({ a: 'x | y\nz' }, { a: 'p|q' });
    expect(text).toContain('| a | x \\| y z | p\\|q |');
  });

  it('shows a visible MISSING cell for a key one language lacks', () => {
    const text = build({ a: 'x', only: 'y' }, { a: 'z', extra: 'w' });
    expect(text).toContain('| only | y | MISSING |');
    expect(text).toContain('| extra | MISSING | w |');
  });

  it('lists the copy markers still in the code', () => {
    const text = reviewMarkdown({
      en: {},
      es: {},
      hashes,
      signedOff: unsigned,
      markers: [
        { file: 'src/components/About/About.tsx', line: 11 },
        { file: 'src/app/[locale]/page.tsx', line: 33 },
      ],
    });
    expect(text).toContain('src/components/About/About.tsx:11');
    expect(text).toContain('src/app/[locale]/page.tsx:33');
  });

  it('says so when no marker is left', () => {
    expect(build({}, {})).toMatch(/no copy markers/i);
  });

  it('ends with the current hash per language and its sign-off state', () => {
    const text = build({ a: 'x' }, { a: 'y' }, { en: 'aaa', es: 'old' });
    const lines = text.trimEnd().split('\n');
    expect(lines.at(-2)).toBe('English: aaa (matches the recorded sign-off)');
    expect(lines.at(-1)).toBe(
      'Spanish: bbb (differs from the recorded sign-off)',
    );
  });
});

describe('hashLines', () => {
  it('reports a missing sign-off', () => {
    expect(hashLines({ hashes, signedOff: unsigned })).toEqual([
      'English: aaa (not signed off)',
      'Spanish: bbb (not signed off)',
    ]);
  });
});

describe('findMarkers', () => {
  it('finds placeholder attributes and the intro flag, with line numbers', () => {
    const files = [
      {
        file: 'src/a.tsx',
        text: '<p>\n  <i data-placeholder="">x</i>\n</p>',
      },
      { file: 'src/b.ts', text: 'x\ny\nz: { placeholderIntro: true },' },
      { file: 'src/c.ts', text: 'placeholderIntro?: true;\nconst ok = 1;' },
    ];
    expect(findMarkers(files)).toEqual([
      { file: 'src/a.tsx', line: 2 },
      { file: 'src/b.ts', line: 3 },
    ]);
  });
});

describe('run', () => {
  it('prints the usage and fails on an unknown command', () => {
    const result = run(['nope']);
    expect(result.exitCode).toBe(1);
    expect(result.lines.join('\n')).toMatch(/Usage/);
    expect(run([]).exitCode).toBe(1);
  });

  it('prints one hash line per language for the hash command', () => {
    const result = run(['hash']);
    expect(result.exitCode).toBe(0);
    expect(result.lines).toHaveLength(2);
    expect(result.lines[0]).toMatch(/^English: [0-9a-f]{64} /);
    expect(result.lines[1]).toMatch(/^Spanish: [0-9a-f]{64} /);
  });

  it('prints a table row for the real hero headline in the review command', () => {
    const result = run(['review']);
    expect(result.exitCode).toBe(0);
    expect(result.lines.join('\n')).toContain('| Hero.headline |');
  });
});

// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { blockProof } from '../src/lib/case-study-chapters.ts';
import { excerpts, type Excerpt } from '../src/lib/excerpts.ts';
import { proofTargets } from '../src/lib/proof-links.ts';

const entries = Object.entries(excerpts) as [string, Excerpt][];

// A folder whose name starts with a dot, other than the workflows folder:
// the local folders of a working copy are all of this shape. Generic on
// purpose, so this file names none of them.
const dotFolderPath = /(^|[^\w.])\.(?!github\/)[a-z][\w-]*\//;

// A numbered decision reference such as the ones local notes carry.
const decisionNumber = /\bD-\d{2}\b/;

describe('the quoted excerpts', () => {
  it('has at least the deploy guard', () => {
    expect(entries.map(([id]) => id)).toContain('deployGuard');
  });

  it.each(entries)('%s is short, numbered and well formed', (_id, excerpt) => {
    expect(excerpt.lines.length).toBeGreaterThan(0);
    expect(excerpt.lines.length).toBeLessThanOrEqual(15);
    expect(Number.isInteger(excerpt.startLine)).toBe(true);
    expect(excerpt.startLine).toBeGreaterThan(0);
  });

  it.each(entries)(
    '%s emphasises lines inside the excerpt, in one region',
    (_id, excerpt) => {
      for (const index of excerpt.emphasis) {
        expect(Number.isInteger(index)).toBe(true);
        expect(index).toBeGreaterThanOrEqual(0);
        expect(index).toBeLessThan(excerpt.lines.length);
      }
      const sorted = [...excerpt.emphasis].sort((a, b) => a - b);
      sorted.forEach((index, at) => {
        if (at > 0) expect(index).toBe(sorted[at - 1] + 1);
      });
    },
  );

  it.each(entries)(
    '%s quotes no local folder path and no decision number',
    (_id, excerpt) => {
      for (const line of excerpt.lines) {
        expect(line, line).not.toMatch(dotFolderPath);
        expect(line, line).not.toMatch(decisionNumber);
      }
    },
  );

  it.each(entries)('%s quotes a file, not a folder', (_id, excerpt) => {
    expect(proofTargets[excerpt.target].kind).toBe('blob');
  });

  it('emphasises the line that holds the guard comparison', () => {
    const { lines, emphasis } = excerpts.deployGuard;
    for (const index of emphasis) {
      expect(lines[index]).toContain('. == [] or . == ');
    }
  });

  it('links the deploy guard to the file it quotes', () => {
    expect(blockProof.deployGuard).toBe(excerpts.deployGuard.target);
  });
});

describe('the hygiene patterns', () => {
  it('flag a dot-folder path and a decision number', () => {
    expect(dotFolderPath.test('see .hidden/notes.md')).toBe(true);
    expect(dotFolderPath.test('cat ./.hidden/notes.md')).toBe(true);
    expect(decisionNumber.test(`as decided in D-${'07'}`)).toBe(true);
  });

  it('let the workflows folder and ordinary shell text through', () => {
    expect(dotFolderPath.test('uses: .github/workflows/x.yml')).toBe(false);
    expect(
      dotFolderPath.test("jq -c '[(.resource_changes // [])[] | .a]'"),
    ).toBe(false);
    expect(decisionNumber.test('exit 1')).toBe(false);
  });
});

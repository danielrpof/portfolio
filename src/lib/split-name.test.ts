// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { splitName } from './split-name';

describe('splitName', () => {
  it('splits the full name into two words and 14 letters numbered in order', () => {
    const words = splitName('Daniel Restrepo', 'en');
    expect(words.map((word) => word.text)).toEqual(['Daniel', 'Restrepo']);
    const letters = words.flatMap((word) => word.letters);
    expect(letters).toHaveLength(14);
    expect(letters.map((letter) => letter.index)).toEqual(
      Array.from({ length: 14 }, (_, i) => i),
    );
    expect(letters.map((letter) => letter.char).join('')).toBe(
      'DanielRestrepo',
    );
  });

  it('ignores leading, trailing and repeated spaces', () => {
    expect(splitName('  Daniel   Restrepo \t ', 'es')).toEqual(
      splitName('Daniel Restrepo', 'es'),
    );
  });

  it.each(['', '   ', '\t\n '])('gives no words for %j', (name) => {
    expect(splitName(name, 'en')).toEqual([]);
  });

  it('keeps a decomposed accent inside its letter', () => {
    const nfd = 'Ñúñez';
    const letters = splitName(nfd, 'es').flatMap((word) => word.letters);
    expect(letters).toHaveLength(5);
    expect(letters.map((letter) => letter.char).join('')).toBe(
      nfd.normalize('NFC'),
    );
  });

  it('never yields an empty letter', () => {
    for (const name of ['Daniel Restrepo', ' Ñúñez  Ana ', 'Ñú']) {
      for (const word of splitName(name, 'en')) {
        for (const letter of word.letters) {
          expect(letter.char).not.toBe('');
        }
      }
    }
  });
});

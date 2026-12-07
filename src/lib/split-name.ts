export type NameLetter = { char: string; index: number };
export type NameWord = { text: string; letters: NameLetter[] };

// Splits a display name into words and user-perceived letters (graphemes).
// The text is NFC-normalised first, so a decomposed accent stays one letter,
// and the letters are numbered left to right across all words with a single
// running index. Blank input gives no words.
export function splitName(name: string, locale: string): NameWord[] {
  const segmenter = new Intl.Segmenter(locale, { granularity: 'grapheme' });
  const words = name
    .normalize('NFC')
    .trim()
    .split(/\s+/)
    .filter((word) => word !== '');

  let index = 0;
  return words.map((text) => ({
    text,
    letters: Array.from(segmenter.segment(text), ({ segment }) => ({
      char: segment,
      index: index++,
    })),
  }));
}

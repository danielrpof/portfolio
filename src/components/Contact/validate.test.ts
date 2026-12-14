// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  LIMITS,
  cleanName,
  toLf,
  validateContact,
  type ContactValues,
} from './validate';

const VALID: ContactValues = {
  name: 'Ana',
  email: 'ana@example.test',
  message: 'Hello',
};

const check = (patch: Partial<ContactValues>) =>
  validateContact({ ...VALID, ...patch });

// 100 lines joined by `separator`. Once every line break counts as one
// character, the text is exactly `total` characters long.
function lines(separator: string, total: number): string {
  const rows = Array.from({ length: 100 }, () => 'a'.repeat(49));
  const lfLength = rows.join('\n').length;
  return rows.join(separator) + 'a'.repeat(total - lfLength);
}

describe('validateContact', () => {
  it('returns no errors for a valid trio', () => {
    expect(validateContact(VALID)).toEqual({});
  });

  it.each(['name', 'email', 'message'] as const)(
    'flags an empty and a whitespace-only %s as empty',
    (field) => {
      expect(check({ [field]: '' })[field]).toBe('empty');
      expect(check({ [field]: '   ' })[field]).toBe('empty');
      expect(check({ [field]: ' \t ' })[field]).toBe('empty');
    },
  );

  it('flags a message of only spaces and line breaks as empty', () => {
    expect(check({ message: ' \r\n \n\r  ' }).message).toBe('empty');
  });

  it('flags only the empty fields when all three are empty', () => {
    expect(validateContact({ name: '', email: '', message: '' })).toEqual({
      name: 'empty',
      email: 'empty',
      message: 'empty',
    });
  });

  describe('caps', () => {
    it('accepts a name of 100 characters and rejects 101', () => {
      expect(check({ name: 'a'.repeat(LIMITS.name) }).name).toBeUndefined();
      expect(check({ name: 'a'.repeat(LIMITS.name + 1) }).name).toBe('tooLong');
    });

    it('accepts an email of 254 characters and rejects 255', () => {
      const domain = '@example.test';
      const at254 = 'a'.repeat(254 - domain.length) + domain;
      const at255 = 'a' + at254;
      expect(at254).toHaveLength(254);
      expect(check({ email: at254 }).email).toBeUndefined();
      expect(check({ email: at255 }).email).toBe('tooLong');
    });

    it('accepts a message of 5000 characters and rejects 5001', () => {
      expect(
        check({ message: 'a'.repeat(LIMITS.message) }).message,
      ).toBeUndefined();
      expect(check({ message: 'a'.repeat(LIMITS.message + 1) }).message).toBe(
        'tooLong',
      );
      expect(check({ message: lines('\n', 5001) }).message).toBe('tooLong');
    });

    it.each([
      ['CRLF', '\r\n'],
      ['lone CR', '\r'],
      ['LF', '\n'],
    ])('measures a 5000 character message with %s line breaks', (_, sep) => {
      // Raw, the CRLF form is 5099 characters long.
      expect(check({ message: lines(sep, 5000) }).message).toBeUndefined();
      expect(check({ message: lines(sep, 5001) }).message).toBe('tooLong');
    });

    it('measures after trimming', () => {
      expect(
        check({ message: `  ${'a'.repeat(LIMITS.message)}  ` }).message,
      ).toBeUndefined();
      expect(
        check({ name: ` ${'a'.repeat(LIMITS.name)} ` }).name,
      ).toBeUndefined();
    });

    it('counts UTF-16 code units, the way maxlength does', () => {
      expect(check({ name: '😀'.repeat(50) }).name).toBeUndefined();
      expect(check({ name: '😀'.repeat(51) }).name).toBe('tooLong');
    });
  });

  describe('email shape', () => {
    it.each([
      'ana',
      'ana@',
      '@example.test',
      'ana@example',
      'ana@@example.test',
      'ana @example.test',
      'ana@example.test, bob@example.test',
      'ana@example.test;bob@example.test',
      'Ana <ana@example.test>',
      '"ana"@example.test',
      'ana@exa(mple.test',
      'ana\\@example.test',
      'ana@exa[mple.test',
      'ana@.example.test',
      'ana@example..test',
    ])('flags %j as malformed', (email) => {
      expect(check({ email }).email).toBe('malformed');
    });

    it.each([
      'ana@example.test',
      'ana.b+tag@sub.example.co',
      '  ana@example.test ',
    ])('accepts %j', (email) => {
      expect(check({ email }).email).toBeUndefined();
    });
  });

  describe('hidden characters in an email', () => {
    it.each([
      ['a next-line control (U+0085)', 'ana\u0085@example.test'],
      ['a right-to-left override (U+202E)', 'ana\u202E@example.test'],
      ['a zero-width space (U+200B)', 'ana\u200B@example.test'],
      ['a byte order mark (U+FEFF)', 'ana\uFEFF@example.test'],
      ['a line separator (U+2028)', 'ana\u2028@example.test'],
      ['a paragraph separator (U+2029)', 'ana\u2029@example.test'],
      ['a null character', 'ana\u0000@example.test'],
      ['one in the domain', 'ana@exam\u200Bple.test'],
      [
        'a line break that would add a header',
        'ana@example.test\r\nBcc: x@example.test',
      ],
    ])('flags %s as characters', (_, email) => {
      expect(check({ email }).email).toBe('characters');
    });

    it('flags a hidden character with no at sign as characters, not malformed', () => {
      expect(check({ email: 'ana\u202E' }).email).toBe('characters');
    });

    it('still flags a plain address with no at sign as malformed', () => {
      expect(check({ email: 'ana.example.test' }).email).toBe('malformed');
    });

    it('checks empty, then too long, then characters, then malformed', () => {
      expect(check({ email: '\u0085' }).email).toBe('characters');
      expect(check({ email: ' ' }).email).toBe('empty');
      const long = 'a'.repeat(254) + '\u200B';
      expect(check({ email: long }).email).toBe('tooLong');
    });

    it('accepts ordinary non-ASCII letters', () => {
      expect(check({ email: 'ana\u00F1@example.test' }).email).toBeUndefined();
    });

    it('accepts a name that has a hidden character next to visible ones', () => {
      expect(check({ name: 'Ana\u202E' }).name).toBeUndefined();
    });
  });

  describe('a name that is empty once cleaned', () => {
    it.each([
      ['a zero-width space (U+200B)', '\u200B'],
      ['a word joiner (U+2060)', '\u2060'],
      ['a soft hyphen (U+00AD)', '\u00AD'],
      ['a byte order mark (U+FEFF)', '\uFEFF'],
      ['a right-to-left override (U+202E)', '\u202E'],
      ['a tag character (U+E0041)', '\u{E0041}'],
      ['a next-line control (U+0085)', '\u0085'],
      ['a line separator (U+2028)', '\u2028'],
      ['a paragraph separator (U+2029)', '\u2029'],
      ['hidden characters between spaces', ' \u200B \u202E \u2060 '],
    ])('flags %s as empty', (_, name) => {
      expect(check({ name }).name).toBe('empty');
    });

    it('still flags a name of 101 visible characters as too long', () => {
      expect(check({ name: 'a'.repeat(101) }).name).toBe('tooLong');
    });
  });

  describe('cleanName', () => {
    it.each([
      ['keeps an ordinary name', 'Ana Maria', 'Ana Maria'],
      [
        'keeps letters outside ASCII',
        'Jos\u00E9 N\u00FA\u00F1ez',
        'Jos\u00E9 N\u00FA\u00F1ez',
      ],
      ['removes a right-to-left override', 'Evil\u202EName', 'EvilName'],
      ['removes isolates and marks', 'A\u2066b\u200Fc', 'Abc'],
      ['removes a zero-width space', 'Ana\u200BMaria', 'AnaMaria'],
      ['removes a zero-width joiner', 'Ra\u200Dm', 'Ram'],
      ['removes a zero-width non-joiner', 'Ra\u200Cm', 'Ram'],
      ['removes a word joiner and a soft hyphen', 'A\u2060n\u00ADa', 'Ana'],
      ['removes a byte order mark inside the text', 'An\uFEFFa', 'Ana'],
      ['removes tag characters', 'Ana\u{E0041}\u{E007F}', 'Ana'],
      ['turns a control into a space', 'Ana\u0085Maria', 'Ana Maria'],
      ['turns a tab into a space', 'Ana\tMaria', 'Ana Maria'],
      ['turns a line break into a space', 'Ana\r\nMaria', 'Ana Maria'],
      [
        'turns separators into a space',
        'Ana\u2028Maria\u2029Lopez',
        'Ana Maria Lopez',
      ],
      [
        'collapses runs of spaces and trims',
        '  Ana   \u200B  Maria ',
        'Ana Maria',
      ],
      [
        'returns an empty string for hidden characters only',
        '\u200B\u202E',
        '',
      ],
    ])('%s', (_, input, expected) => {
      expect(cleanName(input)).toBe(expected);
    });
  });

  it('returns only the four known codes', () => {
    const codes = new Set(['empty', 'malformed', 'tooLong', 'characters']);
    const errors = validateContact({
      name: 'a'.repeat(101),
      email: 'nope',
      message: '',
    });
    expect(Object.values(errors)).toHaveLength(3);
    for (const code of Object.values(errors))
      expect(codes.has(code)).toBe(true);
    expect(codes.size).toBe(4);
  });
});

describe('toLf', () => {
  it('turns CRLF and lone CR into LF', () => {
    expect(toLf('a\r\nb\rc')).toBe('a\nb\nc');
  });

  it('leaves LF alone', () => {
    expect(toLf('a\nb')).toBe('a\nb');
  });
});

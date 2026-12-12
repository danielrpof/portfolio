// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { LIMITS, toLf, validateContact, type ContactValues } from './validate';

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
      'ana@example.test\r\nBcc: x@example.test',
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

  it('returns only the three known codes', () => {
    const codes = new Set(['empty', 'malformed', 'tooLong']);
    const errors = validateContact({
      name: 'a'.repeat(101),
      email: 'nope',
      message: '',
    });
    expect(Object.values(errors)).toHaveLength(3);
    for (const code of Object.values(errors))
      expect(codes.has(code)).toBe(true);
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

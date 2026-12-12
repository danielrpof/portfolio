export const LIMITS = { name: 100, email: 254, message: 5000 } as const;

export type Field = keyof typeof LIMITS;
export type ErrorCode = 'empty' | 'malformed' | 'tooLong';
export type FieldErrors = Partial<Record<Field, ErrorCode>>;
export type ContactValues = Record<Field, string>;

// Line breaks become LF so the count matches what `maxlength` counts in the
// browser, while a submitted form carries them as CRLF.
export function toLf(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

// Deliberately strict, not RFC-complete: one at sign, a non-empty local part, a
// dotted domain, and none of the characters that could add a second address or
// a display name (whitespace, comma, semicolon, angle bracket, parenthesis,
// square bracket, backslash, double quote).
const EMAIL =
  /^[^\s@,;<>()[\]\\"]+@[^\s@,;<>()[\]\\".]+(\.[^\s@,;<>()[\]\\".]+)+$/;

// Returns codes only, never text: the page turns a code into words in the
// visitor's language. Lengths are UTF-16 code units, as `maxlength` counts.
export function validateContact(raw: ContactValues): FieldErrors {
  const name = raw.name.trim();
  const email = raw.email.trim();
  const message = toLf(raw.message).trim();
  const errors: FieldErrors = {};

  if (!name) errors.name = 'empty';
  else if (name.length > LIMITS.name) errors.name = 'tooLong';

  if (!email) errors.email = 'empty';
  else if (email.length > LIMITS.email) errors.email = 'tooLong';
  else if (!EMAIL.test(email)) errors.email = 'malformed';

  if (!message) errors.message = 'empty';
  else if (message.length > LIMITS.message) errors.message = 'tooLong';

  return errors;
}

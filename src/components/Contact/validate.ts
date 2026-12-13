export const LIMITS = { name: 100, email: 254, message: 5000 } as const;

export type Field = keyof typeof LIMITS;
export type ErrorCode = 'empty' | 'malformed' | 'tooLong' | 'characters';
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

// Control, format (which includes bidi marks and zero-width characters) and
// separator characters cannot be seen, so an address carrying one would not be
// the address the visitor meant. The check reads Unicode categories on code
// points, so no list of look-alikes is needed.
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

// The name as it appears in the email subject and body, on one line. Format
// characters (bidi marks, zero-width characters and joiners) are removed,
// because they can reorder or hide text. Control characters and line or
// paragraph separators would break the line, so each becomes a space. Runs of
// spaces collapse and the ends are trimmed. A name made only of such
// characters comes out empty, and the validator treats it as empty.
export function cleanName(text: string): string {
  return text
    .replace(/\p{Cf}/gu, '')
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
}

// Returns codes only, never text: the page turns a code into words in the
// visitor's language. Lengths are UTF-16 code units, as `maxlength` counts.
export function validateContact(raw: ContactValues): FieldErrors {
  const name = raw.name.trim();
  const email = raw.email.trim();
  const message = toLf(raw.message).trim();
  const errors: FieldErrors = {};

  // Emptiness is judged on the cleaned name, the name the owner will see.
  // Length is judged on what the visitor typed, as `maxlength` counts it.
  if (!cleanName(name)) errors.name = 'empty';
  else if (name.length > LIMITS.name) errors.name = 'tooLong';

  if (!email) errors.email = 'empty';
  else if (email.length > LIMITS.email) errors.email = 'tooLong';
  else if (HIDDEN.test(email)) errors.email = 'characters';
  else if (!EMAIL.test(email)) errors.email = 'malformed';

  if (!message) errors.message = 'empty';
  else if (message.length > LIMITS.message) errors.message = 'tooLong';

  return errors;
}

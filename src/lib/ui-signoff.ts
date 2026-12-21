import { createHash } from 'node:crypto';

// Hash the parsed message object, not the file bytes, so reformatting and line
// endings never withdraw a sign-off while any change to a key or its text does.
// Used by tests and the owner's script only; never imported by the site.

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((key) => [key, sortKeys(record[key])]),
    );
  }
  return value;
}

// JSON with the keys of every object sorted; array order is kept.
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

// SHA-256 of the canonical JSON, as 64 lower-case hex characters.
export function canonicalHash(value: unknown): string {
  return createHash('sha256').update(canonicalJson(value)).digest('hex');
}

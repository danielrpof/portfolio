// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { canonicalHash, canonicalJson } from '../src/lib/ui-signoff.ts';

describe('canonicalJson', () => {
  it('sorts keys at every depth and keeps array order', () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: [3, { z: 1, y: 2 }] } })).toBe(
      '{"a":{"c":[3,{"y":2,"z":1}],"d":2},"b":1}',
    );
  });
});

describe('canonicalHash', () => {
  it('ignores key order at every depth', () => {
    expect(canonicalHash({ b: 1, a: { d: 2, c: 3 } })).toBe(
      canonicalHash({ a: { c: 3, d: 2 }, b: 1 }),
    );
  });

  it('ignores line endings and indentation of the source text', () => {
    const text = '{\n  "a": "one",\n  "b": { "c": "two" }\n}\n';
    const reformatted = text.replace(/\n/g, '\r\n').replace(/ {2}/g, '    ');

    expect(reformatted).not.toBe(text);
    expect(canonicalHash(JSON.parse(reformatted))).toBe(
      canonicalHash(JSON.parse(text)),
    );
  });

  it('changes when one character of one value changes', () => {
    expect(canonicalHash({ a: { b: 'hello' } })).not.toBe(
      canonicalHash({ a: { b: 'hellp' } }),
    );
  });

  it('changes when a key is renamed or moved', () => {
    expect(canonicalHash({ a: { b: 'x' } })).not.toBe(
      canonicalHash({ a: { c: 'x' } }),
    );
    expect(canonicalHash({ a: { b: 'x' } })).not.toBe(
      canonicalHash({ a: 'x', b: {} }),
    );
  });

  it('keeps array order significant', () => {
    expect(canonicalHash(['a', 'b'])).not.toBe(canonicalHash(['b', 'a']));
  });

  it('returns 64 lower-case hex characters', () => {
    expect(canonicalHash({ a: 1 })).toMatch(/^[0-9a-f]{64}$/);
  });
});

// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import en from '@/messages/en.json';
import es from '@/messages/es.json';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const css = readFileSync(
  path.join(repoRoot, 'src', 'components', 'NotFound', 'NotFound.module.css'),
  'utf8',
);

const KEYS = ['label', 'title', 'body', 'home', 'caseStudy'] as const;
const messages = { en: en.NotFound, es: es.NotFound };
const arrows = /[→←↗↖↘↙↑↓›»«‹]/;

describe('404 wording', () => {
  for (const [locale, strings] of Object.entries(messages)) {
    for (const key of KEYS) {
      const text: string = strings[key];

      it(`${locale} ${key} is not empty`, () => {
        expect(text.trim().length).toBeGreaterThan(0);
      });

      it(`${locale} ${key} keeps to plain words`, () => {
        expect(text).not.toMatch(/\btrack\b/i);
        expect(text).not.toMatch(arrows);
      });
    }
  }

  for (const key of ['title', 'body', 'home', 'caseStudy'] as const) {
    it(`${key} reads differently in English and Spanish`, () => {
      expect(en.NotFound[key]).not.toBe(es.NotFound[key]);
    });
  }

  it('has exactly the five keys in each language', () => {
    expect(Object.keys(en.NotFound).sort()).toEqual([...KEYS].sort());
    expect(Object.keys(es.NotFound).sort()).toEqual([...KEYS].sort());
  });
});

describe('404 stylesheet', () => {
  it('is not empty', () => {
    expect(css.length).toBeGreaterThan(0);
  });

  for (const property of [
    'text-transform',
    'animation',
    'transition',
    'border-radius',
    'box-shadow',
  ]) {
    it(`declares no ${property}`, () => {
      expect(css).not.toMatch(new RegExp(`(^|[\\s;{])${property}\\s*:`, 'm'));
    });
  }

  it('uses no colour literal', () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(css).not.toMatch(/\b(rgb|hsl)a?\(/i);
  });
});

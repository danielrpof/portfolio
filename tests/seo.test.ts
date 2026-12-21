// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import {
  absoluteUrl,
  pageAlternates,
  personJsonLd,
  serializeJsonLd,
  sitemapAlternates,
} from '@/lib/seo';
import { siteConfig } from '@/lib/site-config';

const MIN_DESCRIPTION = 50;
const MAX_DESCRIPTION = 160;

describe('pageAlternates', () => {
  it('gives the homepage a self canonical and the three language links', () => {
    expect(pageAlternates('en', '')).toEqual({
      canonical: '/en',
      languages: { en: '/en', es: '/es', 'x-default': '/en' },
    });
  });

  it('keeps the path after the language prefix on every link', () => {
    expect(pageAlternates('es', '/projects/drop-tracker')).toEqual({
      canonical: '/es/projects/drop-tracker',
      languages: {
        en: '/en/projects/drop-tracker',
        es: '/es/projects/drop-tracker',
        'x-default': '/en/projects/drop-tracker',
      },
    });
  });

  it('lists the languages in a fixed order, whichever language the page is in', () => {
    const keys = (locale: 'en' | 'es') =>
      Object.keys(pageAlternates(locale, '').languages ?? {});

    expect(keys('en')).toEqual(['en', 'es', 'x-default']);
    expect(keys('es')).toEqual(['en', 'es', 'x-default']);
  });

  it('lists the same three links on a page and on its counterpart', () => {
    expect(pageAlternates('en', '/projects/drop-tracker').languages).toEqual(
      pageAlternates('es', '/projects/drop-tracker').languages,
    );
  });

  it('makes the canonical equal to the own-language link', () => {
    for (const locale of ['en', 'es'] as const) {
      const alternates = pageAlternates(locale, '');
      expect(alternates.canonical).toBe(alternates.languages?.[locale]);
    }
  });
});

describe('absoluteUrl', () => {
  it('starts with the site origin and never doubles the slash', () => {
    for (const path of ['/en', '/es/projects/drop-tracker', '/sitemap.xml']) {
      const url = absoluteUrl(path);
      expect(url.startsWith(siteConfig.siteUrl)).toBe(true);
      expect(url.slice(siteConfig.siteUrl.length)).toBe(path);
    }
  });
});

describe('page descriptions', () => {
  const descriptions = {
    'Metadata.description': [en.Metadata.description, es.Metadata.description],
    'CaseStudy.metaDescription': [
      en.CaseStudy.metaDescription,
      es.CaseStudy.metaDescription,
    ],
  };

  for (const [key, [english, spanish]] of Object.entries(descriptions)) {
    it(`${key} is 50 to 160 characters in each language`, () => {
      for (const text of [english, spanish]) {
        expect(text.length).toBeGreaterThanOrEqual(MIN_DESCRIPTION);
        expect(text.length).toBeLessThanOrEqual(MAX_DESCRIPTION);
      }
    });

    it(`${key} differs between English and Spanish`, () => {
      expect(english).not.toBe(spanish);
    });
  }

  it('differs between the homepage and the case study in each language', () => {
    expect(en.Metadata.description).not.toBe(en.CaseStudy.metaDescription);
    expect(es.Metadata.description).not.toBe(es.CaseStudy.metaDescription);
  });
});

describe('page titles', () => {
  it('gives each of the four pages its own title', () => {
    const titles = [
      en.Metadata.title,
      es.Metadata.title,
      en.CaseStudy.metaTitle,
      es.CaseStudy.metaTitle,
    ];

    expect(new Set(titles).size).toBe(titles.length);
  });
});

describe('sitemapAlternates', () => {
  it('gives absolute links to the page in both languages and the default', () => {
    expect(sitemapAlternates('/es/projects/drop-tracker')).toEqual({
      en: absoluteUrl('/en/projects/drop-tracker'),
      es: absoluteUrl('/es/projects/drop-tracker'),
      'x-default': absoluteUrl('/en/projects/drop-tracker'),
    });
  });

  it('rejects a path that is not in a known language', () => {
    expect(() => sitemapAlternates('/fr')).toThrow();
    expect(() => sitemapAlternates('/english')).toThrow();
  });
});

describe('serializeJsonLd', () => {
  it('leaves no < in the output, so a string cannot close the script tag', () => {
    const out = serializeJsonLd({ name: '</script><script>' });

    expect(out).not.toContain('<');
  });

  it('still parses back to the same value', () => {
    const value = { name: '</script><script>', list: ['a<b'] };

    expect(JSON.parse(serializeJsonLd(value))).toEqual(value);
  });
});

describe('personJsonLd', () => {
  const person = personJsonLd({
    locale: 'es',
    name: 'A name',
    jobTitle: 'A job',
  });

  it('describes a person with their name, page and profiles', () => {
    expect(person['@type']).toBe('Person');
    expect(person.name).toBe('A name');
    expect(person.jobTitle).toBe('A job');
    expect(person.url).toBe(absoluteUrl('/es'));
    expect(person.sameAs).toEqual([
      siteConfig.social.github,
      siteConfig.social.linkedin,
    ]);
  });

  it('takes the address from the site config', () => {
    expect(person.address).toEqual({
      '@type': 'PostalAddress',
      addressLocality: siteConfig.location.locality,
      addressCountry: siteConfig.location.country,
    });
  });

  it('carries no way to contact or locate the person beyond the city', () => {
    const keys = JSON.stringify(person);

    for (const key of ['email', 'telephone', 'streetAddress', 'postalCode']) {
      expect(keys).not.toContain(`"${key}"`);
    }
  });

  it('does not type the city or the country into the helper', () => {
    const source = readFileSync(
      fileURLToPath(new URL('../src/lib/seo.ts', import.meta.url)),
      'utf8',
    );

    for (const value of [
      siteConfig.location.locality,
      siteConfig.location.country,
    ]) {
      expect(source).not.toContain(`'${value}'`);
      expect(source).not.toContain(`"${value}"`);
    }
  });
});

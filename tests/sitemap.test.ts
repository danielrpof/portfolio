// @vitest-environment node
import { describe, expect, it } from 'vitest';
import pages from '../pages.json';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';
import { absoluteUrl } from '@/lib/seo';
import { siteConfig } from '@/lib/site-config';

// The URLs an entry names as its own language versions.
const alternatesOf = (entry: ReturnType<typeof sitemap>[number]) =>
  Object.values(entry.alternates?.languages ?? {}).filter(
    (url): url is string => url !== undefined,
  );

describe('sitemap', () => {
  const entries = sitemap();

  it('has one entry per listed page and is never empty', () => {
    expect(pages.length).toBeGreaterThan(0);
    expect(entries.length).toBeGreaterThan(0);
    expect(entries).toHaveLength(pages.length);
  });

  it('lists the pages in the order of the page list, each once', () => {
    expect(entries.map((entry) => entry.url)).toEqual(pages.map(absoluteUrl));
    expect(new Set(entries.map((entry) => entry.url)).size).toBe(
      entries.length,
    );
  });

  it('puts every URL on the site origin', () => {
    for (const entry of entries) {
      expect(entry.url.startsWith(siteConfig.siteUrl)).toBe(true);
    }
  });

  it('names the English, Spanish and default versions of every page', () => {
    for (const entry of entries) {
      expect(Object.keys(entry.alternates?.languages ?? {}).sort()).toEqual([
        'en',
        'es',
        'x-default',
      ]);
    }
  });

  it('only points at pages that are themselves in the sitemap', () => {
    const urls = new Set(entries.map((entry) => entry.url));

    for (const entry of entries) {
      for (const alternate of alternatesOf(entry)) {
        expect(urls.has(alternate)).toBe(true);
      }
    }
  });

  it('has a page and its counterpart name each other', () => {
    const languages = new Map(
      entries.map((entry) => [entry.url, entry.alternates?.languages]),
    );

    for (const entry of entries) {
      const own = entry.alternates?.languages;

      expect(own?.en === entry.url || own?.es === entry.url).toBe(true);
      for (const alternate of alternatesOf(entry)) {
        expect(languages.get(alternate)).toEqual(own);
      }
    }
  });

  it('is not given a last-modified date', () => {
    for (const entry of entries) {
      expect(entry.lastModified).toBeUndefined();
    }
  });
});

describe('robots', () => {
  const result = robots();

  it('lets every crawler in and disallows nothing', () => {
    expect(result.rules).toEqual({ userAgent: '*', allow: '/' });
    expect(JSON.stringify(result)).not.toContain('disallow');
  });

  it('names the sitemap on the site origin', () => {
    expect(result.sitemap).toBe(absoluteUrl('/sitemap.xml'));
  });
});

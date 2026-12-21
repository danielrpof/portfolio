import type { Metadata } from 'next';
import { routing } from '@/i18n/routing';
import { siteConfig } from './site-config';

export type Locale = (typeof routing.locales)[number];

// Every absolute URL the site emits (canonical, alternates, sitemap, structured
// data) is built here from the one origin in the site config.
export function absoluteUrl(path: string): string {
  return new URL(path, siteConfig.siteUrl).toString();
}

// The canonical and alternate-language links of one page. `path` is what comes
// after the language prefix: '' for the homepage, or a string that starts with
// '/'. The paths are relative; the layout's metadataBase makes them absolute.
// A page that returns its own `alternates` replaces the parent's, so every page
// takes the whole set from here. The keys come out in a fixed order.
export function pageAlternates(
  locale: Locale,
  path: '' | `/${string}`,
): NonNullable<Metadata['alternates']> {
  return {
    canonical: `/${locale}${path}`,
    languages: {
      en: `/en${path}`,
      es: `/es${path}`,
      // The default-language page, which is a real 200 page, not the proxied
      // root that redirects by cookie and browser language.
      'x-default': `/${routing.defaultLocale}${path}`,
    },
  };
}

// The `languages` map of one sitemap entry, as absolute URLs. `page` is a path
// from the page list, such as '/es/projects/drop-tracker'. The default-language
// page is what x-default points at, as in pageAlternates.
export function sitemapAlternates(page: string): Record<string, string> {
  const prefix = routing.locales.find(
    (locale) => page === `/${locale}` || page.startsWith(`/${locale}/`),
  );
  if (prefix === undefined) {
    throw new Error(`Not a page in a known language: ${page}`);
  }
  const rest = page.slice(`/${prefix}`.length);

  return {
    en: absoluteUrl(`/en${rest}`),
    es: absoluteUrl(`/es${rest}`),
    'x-default': absoluteUrl(`/${routing.defaultLocale}${rest}`),
  };
}

// The structured data that describes the person to search engines. The contact
// address, phone number and street are deliberately not part of it. The city
// and country come from the site config.
export function personJsonLd({
  locale,
  name,
  jobTitle,
}: {
  locale: Locale;
  name: string;
  jobTitle: string;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name,
    url: absoluteUrl(`/${locale}`),
    jobTitle,
    sameAs: [siteConfig.social.github, siteConfig.social.linkedin],
    address: {
      '@type': 'PostalAddress',
      addressLocality: siteConfig.location.locality,
      addressCountry: siteConfig.location.country,
    },
  };
}

// JSON for a script tag. Every '<' becomes its unicode escape, so no string in
// the data can close the tag or open another one.
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

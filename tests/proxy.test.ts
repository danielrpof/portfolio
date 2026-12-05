// @vitest-environment node
import { NextRequest } from 'next/server';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { describe, expect, it } from 'vitest';
import { routing } from '@/i18n/routing';
import proxy, { config } from '@/proxy';

const ORIGIN = 'http://localhost:3000';

const matches = (path: string) =>
  unstable_doesMiddlewareMatch({ config, url: `${ORIGIN}${path}` });

describe('proxy matcher', () => {
  it.each(routing.locales)(
    'does not match locale-prefixed routes for %s',
    (locale) => {
      expect(matches(`/${locale}`)).toBe(false);
      expect(matches(`/${locale}/`)).toBe(false);
      expect(matches(`/${locale}/x`)).toBe(false);
    },
  );

  it.each([
    '/favicon.ico',
    '/cv/daniel-restrepo-cv-en.pdf',
    '/cv/daniel-restrepo-cv-es.pdf',
    '/_next/static/a.js',
    '/api',
    '/api/contact',
    '/_vercel',
    '/_vercel/insights/view',
  ])('does not match %s', (path) => {
    expect(matches(path)).toBe(false);
  });

  // The exclusions stop at a path segment boundary, so routes that only share a
  // prefix with them still get locale routing.
  it.each([
    '/',
    '/english',
    '/en-US',
    '/fr',
    '/case-study',
    '/apiary',
    '/api-design',
    '/_vercelx',
  ])('matches %s', (path) => {
    expect(matches(path)).toBe(true);
  });
});

function run(path: string, headers: Record<string, string> = {}) {
  const response = proxy(new NextRequest(`${ORIGIN}${path}`, { headers }));
  const location = response.headers.get('location');
  return { response, location: location ? new URL(location) : null };
}

describe('proxy handler', () => {
  it.each([
    ['es-ES,es;q=0.9', '/es'],
    ['es-CO', '/es'],
    ['fr-FR,es;q=0.9,en;q=0.8', '/es'],
    ['fr-FR', '/en'],
  ])(
    'redirects / with accept-language %s to %s',
    (acceptLanguage, expected) => {
      const { location } = run('/', { 'accept-language': acceptLanguage });
      expect(location?.pathname).toBe(expected);
    },
  );

  it('redirects / to /en with no accept-language', () => {
    expect(run('/').location?.pathname).toBe('/en');
  });

  it('prefers a valid NEXT_LOCALE cookie over accept-language', () => {
    const { location } = run('/', {
      cookie: 'NEXT_LOCALE=en',
      'accept-language': 'es',
    });
    expect(location?.pathname).toBe('/en');
  });

  it('ignores an invalid NEXT_LOCALE cookie', () => {
    const { location } = run('/', {
      cookie: 'NEXT_LOCALE=garbage',
      'accept-language': 'es',
    });
    expect(location?.pathname).toBe('/es');
  });

  it('redirects an unprefixed path under the detected locale', () => {
    expect(
      run('/case-study', { 'accept-language': 'es' }).location?.pathname,
    ).toBe('/es/case-study');
  });

  it('keeps the request origin for a protocol-relative path', () => {
    const { location } = run('//evil.example');
    expect(location?.origin).toBe(ORIGIN);
  });

  it.each([
    ['/', {}],
    ['/', { 'accept-language': 'es' }],
    ['/', { cookie: 'NEXT_LOCALE=garbage', 'accept-language': 'es' }],
    ['/case-study', { 'accept-language': 'es' }],
    ['//evil.example', {}],
  ] as const)(
    'redirects %s with %j and never sets a cookie',
    (path, headers) => {
      const { response } = run(path, { ...headers });
      expect([307, 308]).toContain(response.status);
      expect(response.headers.get('set-cookie')).toBeNull();
    },
  );

  // The redirect target depends on the cookie and Accept-Language, so no shared
  // cache may store it and replay one visitor's locale to everyone.
  it.each([
    ['/', {}],
    ['/', { 'accept-language': 'es' }],
    ['/case-study', { cookie: 'NEXT_LOCALE=es' }],
  ] as const)(
    'marks the %s redirect with %j as uncacheable',
    (path, headers) => {
      const { response } = run(path, { ...headers });
      const vary = (response.headers.get('vary') ?? '')
        .toLowerCase()
        .split(',')
        .map((v) => v.trim());
      expect(vary).toEqual(
        expect.arrayContaining(['cookie', 'accept-language']),
      );
      expect(response.headers.get('cache-control')).toBe('private, no-store');
    },
  );
});

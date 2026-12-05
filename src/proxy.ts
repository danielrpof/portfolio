// The one deliberate exception to static-only pages: request-time locale routing
// only, it renders nothing (docs/adr/0001-request-time-proxy-for-locale-routing.md).
// Locale-prefixed routes never reach it. Every request to `/` or an unprefixed
// path is a billed function invocation, so keep the matcher narrow. The locale
// list in the regex must match `routing.locales` (guarded by tests/proxy.test.ts).
import createMiddleware from 'next-intl/middleware';
import type { NextRequest } from 'next/server';
import { routing } from './i18n/routing';

const handleI18nRouting = createMiddleware(routing);

export default function proxy(request: NextRequest) {
  const response = handleI18nRouting(request);
  // The proxy reads the locale preference and never writes it; only the locale
  // switch does. This also covers the invalid-cookie rewrite.
  response.headers.delete('set-cookie');
  // The result depends on the cookie and Accept-Language, so a shared cache must
  // never store it and replay one visitor's locale to everyone.
  const vary = new Set(
    (response.headers.get('vary') ?? '')
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean),
  );
  vary.add('Cookie');
  vary.add('Accept-Language');
  response.headers.set('vary', [...vary].join(', '));
  response.headers.set('cache-control', 'private, no-store');
  return response;
}

// Exclusions end at a path segment boundary, so `/apiary` still gets locale routing.
export const config = {
  matcher: [
    '/((?!en(?:/|$)|es(?:/|$)|api(?:/|$)|_next/|_vercel(?:/|$)|.*\\..*).*)',
  ],
};

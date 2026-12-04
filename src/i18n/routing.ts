import { defineRouting } from 'next-intl/routing';

export const routing = defineRouting({
  locales: ['en', 'es'],
  defaultLocale: 'en',
  localePrefix: 'always',
  // Persistent for one year (maxAge is in seconds); next-intl defaults to a session cookie.
  localeCookie: {
    name: 'NEXT_LOCALE',
    maxAge: 31536000,
    sameSite: 'lax',
  },
});

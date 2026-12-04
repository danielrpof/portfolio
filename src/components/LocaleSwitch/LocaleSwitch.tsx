'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useSyncExternalStore } from 'react';
import { Link, usePathname } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';

const subscribeToHash = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};
const getHash = () => window.location.hash;
const getServerHash = () => '';

// Unstyled functional locale switch. The current locale is plain text; the other
// is a real link to the same path and #hash. next-intl's locale-changing Link
// writes the locale preference cookie on click, so nothing here touches cookies.
export function LocaleSwitch() {
  const t = useTranslations('LocaleSwitch');
  const current = useLocale();
  const pathname = usePathname();
  const hash = useSyncExternalStore(subscribeToHash, getHash, getServerHash);

  return (
    <nav aria-label={t('label')}>
      {routing.locales.map((locale) =>
        locale === current ? (
          <span key={locale} aria-current="true" lang={locale}>
            {t(locale)}
          </span>
        ) : (
          <Link
            key={locale}
            href={`${pathname}${hash}`}
            locale={locale}
            lang={locale}
            hrefLang={locale}
          >
            {t(locale)}
          </Link>
        ),
      )}
    </nav>
  );
}

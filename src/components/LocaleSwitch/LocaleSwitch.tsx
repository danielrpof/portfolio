'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useSyncExternalStore } from 'react';
import { Link, usePathname } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import styles from './LocaleSwitch.module.css';

const subscribeToHash = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};
const getHash = () => window.location.hash;
const getServerHash = () => '';

// Styled as the pill from the design; behaviour unchanged. The current locale
// is plain text; the other is a real link to the same path and #hash.
// next-intl's locale-changing Link writes the locale preference cookie on
// click, so nothing here touches cookies.
export function LocaleSwitch() {
  const t = useTranslations('LocaleSwitch');
  const current = useLocale();
  const pathname = usePathname();
  const hash = useSyncExternalStore(subscribeToHash, getHash, getServerHash);

  return (
    <nav aria-label={t('label')} className={styles.pill}>
      {routing.locales.map((locale) =>
        locale === current ? (
          <span
            key={locale}
            aria-current="true"
            lang={locale}
            className={`${styles.segment} ${styles.current}`}
          >
            {t(locale)}
          </span>
        ) : (
          <Link
            key={locale}
            href={`${pathname}${hash}`}
            locale={locale}
            lang={locale}
            hrefLang={locale}
            className={`${styles.segment} ${styles.link}`}
          >
            {t(locale)}
          </Link>
        ),
      )}
    </nav>
  );
}

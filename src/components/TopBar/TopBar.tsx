import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { LocaleSwitch } from '@/components/LocaleSwitch/LocaleSwitch';
import { getPathname } from '@/i18n/navigation';
import { sections } from '@/lib/sections';
import { siteConfig } from '@/lib/site-config';
import styles from './TopBar.module.css';

// The site-wide Top bar. It scrolls away with the page and ships no client
// code of its own: the locale switch is the only client component inside it.
// Section links are plain anchors to the homepage in the current locale, so
// they also work from any other page.
export async function TopBar({ locale }: { locale: Locale }) {
  const t = await getTranslations('TopBar');
  const s = await getTranslations('Sections');
  const home = getPathname({ href: '/', locale });

  return (
    <header className={styles.topBar}>
      <div className={`wrap ${styles.inner}`}>
        <a href={home} className={styles.wordmark} translate="no">
          {t('wordmark')}
        </a>
        <nav aria-label={t('sectionsLabel')} className={styles.sections}>
          <ul className={styles.sectionList}>
            {sections.map(({ id, key }) => (
              <li key={id}>
                <a href={`${home}#${id}`} className={styles.sectionLink}>
                  {s(`${key}.title`)}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className={styles.actions}>
          <LocaleSwitch />
          <a
            className={styles.cv}
            href={siteConfig.cv[locale]}
            target="_blank"
            rel="noopener"
            data-placeholder={siteConfig.placeholderCv ? '' : undefined}
          >
            {t('cv')}
            <span className="srOnly"> {t('cvHint')}</span>
          </a>
        </div>
      </div>
    </header>
  );
}

import { getTranslations } from 'next-intl/server';
import { siteConfig } from '@/lib/site-config';
import styles from './HeroSlot.module.css';

// Placeholder, replaced wholesale by the Phase 3 cover hero.
export async function HeroSlot() {
  const t = await getTranslations('Hero');

  return (
    <div className={styles.hero}>
      <h1 className={styles.name} translate="no">
        {t('name')}
      </h1>
      <p className={styles.lede}>{t('pitch')}</p>
      <ul className={styles.links} aria-label={t('linksLabel')}>
        <li>
          <a href={siteConfig.social.github} translate="no">
            {t('github')}
          </a>
        </li>
        <li>
          <a href={siteConfig.social.linkedin} translate="no">
            {t('linkedin')}
          </a>
        </li>
      </ul>
    </div>
  );
}

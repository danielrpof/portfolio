import { getTranslations } from 'next-intl/server';
import { siteConfig } from '@/lib/site-config';
import styles from './page.module.css';

export default async function HomePage() {
  const t = await getTranslations('HomePage');

  return (
    <main className={styles.main}>
      <h1 className={styles.title}>{t('title')}</h1>
      <p className={styles.status}>{t('status')}</p>
      <ul className={styles.links} aria-label={t('linksLabel')}>
        <li>
          <a className={styles.link} href={siteConfig.social.github}>
            {t('github')}
          </a>
        </li>
        <li>
          <a className={styles.link} href={siteConfig.social.linkedin}>
            {t('linkedin')}
          </a>
        </li>
      </ul>
    </main>
  );
}

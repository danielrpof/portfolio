import { getTranslations } from 'next-intl/server';
import styles from './About.module.css';

// One short paragraph on what the owner is looking for. The facts about the
// semester, the city and remote work are in the section intro above it.
export async function About() {
  const t = await getTranslations('About');

  return (
    <div className={styles.prose} data-entrance-item>
      <p data-placeholder="">{t('body')}</p>
    </div>
  );
}

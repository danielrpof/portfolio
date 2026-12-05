import { getTranslations } from 'next-intl/server';
import { sections } from '@/lib/sections';
import styles from './Tracklist.module.css';

// Numbered links to the sections, in registry order. The number is part of the
// link text, so the accessible name contains the visible label.
export async function Tracklist() {
  const t = await getTranslations('Tracklist');
  const s = await getTranslations('Sections');

  return (
    <nav aria-label={t('label')} className={styles.nav}>
      <ol className={styles.list}>
        {sections.map(({ id, key }, i) => (
          <li key={id}>
            <a href={`#${id}`} className={styles.link}>
              <span className={styles.number}>{i + 1}</span>
              <span className={styles.name}>{s(`${key}.title`)}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

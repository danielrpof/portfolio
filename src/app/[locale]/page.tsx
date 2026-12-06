import { getTranslations } from 'next-intl/server';
import { Grooves } from '@/components/Grooves/Grooves';
import { HeroSlot } from '@/components/HeroSlot/HeroSlot';
import { SectionShell } from '@/components/SectionShell/SectionShell';
import { Tracklist } from '@/components/Tracklist/Tracklist';
import { sections } from '@/lib/sections';
import styles from './page.module.css';

export default async function HomePage() {
  const s = await getTranslations('Sections');

  return (
    <main id="main" className={styles.main}>
      <div className={styles.heroFrame}>
        <Grooves />
        <div className={`wrap ${styles.frameInner}`}>
          <HeroSlot />
          <Tracklist />
        </div>
      </div>
      <div data-hero-end aria-hidden="true" className={styles.heroEnd} />
      {sections.map(({ id, key }) => (
        <SectionShell
          key={id}
          id={id}
          title={s(`${key}.title`)}
          intro={s(`${key}.intro`)}
        />
      ))}
    </main>
  );
}

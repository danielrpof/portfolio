import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { About } from '@/components/About/About';
import { Contact } from '@/components/Contact/Contact';
import { DropTrackerSection } from '@/components/DropTrackerSection/DropTrackerSection';
import { Grooves } from '@/components/Grooves/Grooves';
import { Hero } from '@/components/Hero/Hero';
import { HowIWork } from '@/components/HowIWork/HowIWork';
import { OtherProjects } from '@/components/OtherProjects/OtherProjects';
import { SectionShell } from '@/components/SectionShell/SectionShell';
import { Skills } from '@/components/Skills/Skills';
import { Tracklist } from '@/components/Tracklist/Tracklist';
import { routing } from '@/i18n/routing';
import { sections, type SectionId } from '@/lib/sections';
import { pageAlternates, personJsonLd, serializeJsonLd } from '@/lib/seo';
import styles from './page.module.css';

type SectionContent = {
  Content: () => ReactNode | Promise<ReactNode>;
  offset?: 'prose';
  placeholderIntro?: true;
};

// What each section shows under its intro. The map lives here, not in
// sections.ts, so that file stays plain data that client code can import
// without pulling in a section's components. A section that maps to null keeps
// the bare shell, and a section missing from the map fails the type check.
const sectionContent = {
  'drop-tracker': { Content: DropTrackerSection },
  'how-i-work': { Content: HowIWork, placeholderIntro: true },
  'other-projects': { Content: OtherProjects },
  skills: { Content: Skills },
  about: { Content: About, offset: 'prose' },
  contact: { Content: Contact },
} satisfies Record<SectionId, SectionContent | null>;

// The title comes from the layout. Only the description and the alternates are
// set here: any other page-level metadata object would replace the layout's.
export async function generateMetadata({
  params,
}: PageProps<'/[locale]'>): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'Metadata' });

  return {
    description: t('description'),
    alternates: pageAlternates(locale, ''),
  };
}

export default async function HomePage({ params }: PageProps<'/[locale]'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const [s, t, hero, meta] = await Promise.all([
    getTranslations('Sections'),
    getTranslations('Tracklist'),
    getTranslations('Hero'),
    getTranslations('Metadata'),
  ]);

  return (
    <main id="main" className={styles.main}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(
            personJsonLd({
              locale,
              name: hero('name'),
              jobTitle: meta('jobTitle'),
            }),
          ),
        }}
      />
      <div className={styles.heroFrame}>
        <Grooves />
        <div className={`wrap ${styles.frameInner}`}>
          <Hero
            tracklist={
              <Tracklist
                label={t('label')}
                items={sections.map(({ id, key }) => ({
                  id,
                  label: s(`${key}.title`),
                }))}
              />
            }
          />
        </div>
      </div>
      <div data-hero-end aria-hidden="true" className={styles.heroEnd} />
      {sections.map(({ id, key }) => {
        const entry: SectionContent | null = sectionContent[id];

        return (
          <SectionShell
            key={id}
            id={id}
            title={s(`${key}.title`)}
            intro={s(`${key}.intro`)}
            offset={entry?.offset}
            introPlaceholder={entry?.placeholderIntro}
          >
            {entry ? <entry.Content /> : undefined}
          </SectionShell>
        );
      })}
    </main>
  );
}

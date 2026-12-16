import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { InternalLink, ProofLink } from '@/components/ProofLink/ProofLink';
import { routing } from '@/i18n/routing';
import { repoUrl } from '@/lib/proof-links';
import styles from './page.module.css';

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/projects/drop-tracker'>): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'CaseStudy' });

  return { title: t('metaTitle') };
}

export default async function DropTrackerCaseStudyPage() {
  const [t, proof] = await Promise.all([
    getTranslations('CaseStudy'),
    getTranslations('Proof'),
  ]);

  return (
    <main id="main" className={styles.stub}>
      <div className={`wrap ${styles.content}`}>
        <InternalLink href="/">{t('back')}</InternalLink>
        <h1 className={styles.title}>{t('title')}</h1>
        <p className={styles.body} data-placeholder="">
          {t('body')}
        </p>
        <p className={styles.repo}>
          <ProofLink
            href={repoUrl('drop-tracker')}
            hint={`${proof('repoAt', { repo: 'drop-tracker' })} ${proof('newTab')}`}
          >
            {t('repo')}
          </ProofLink>
        </p>
      </div>
    </main>
  );
}

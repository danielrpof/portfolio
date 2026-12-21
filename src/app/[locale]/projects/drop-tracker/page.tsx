import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { hasLocale } from 'next-intl';
import { getFormatter, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Chapter } from '@/components/CaseStudy/Chapter';
import { Excerpt } from '@/components/CaseStudy/Excerpt';
import { Ladder } from '@/components/CaseStudy/Ladder';
import { PipelineDiagram } from '@/components/CaseStudy/PipelineDiagram';
import { DemoMedia } from '@/components/DropTrackerSection/DemoMedia';
import { LayerList } from '@/components/LayerList/LayerList';
import { InternalLink, ProofLink } from '@/components/ProofLink/ProofLink';
import { Tracklist } from '@/components/Tracklist/Tracklist';
import {
  richTags,
  type CaseStudyContent,
  type ChapterBody,
  type ChapterKit,
  type LadderEntry,
} from '@/content/case-study-content';
import { content as en } from '@/content/en/case-study';
import { content as es } from '@/content/es/case-study';
import { routing } from '@/i18n/routing';
import {
  chapters,
  type BlockId,
  type ChapterId,
} from '@/lib/case-study-chapters';
import { excerpts } from '@/lib/excerpts';
import { stages, type StageId } from '@/lib/pipeline-graph';
import { pageAlternates } from '@/lib/seo';
import {
  hintTarget,
  proofTargets,
  proofUrl,
  repoUrl,
  type ProofTargetId,
} from '@/lib/proof-links';
import styles from './page.module.css';

// Each locale's Content, checked against the one shared type.
const contents = { en, es } satisfies Record<
  (typeof routing.locales)[number],
  CaseStudyContent
>;

// The credits are names of tools, never translated, so they live here and only
// the role in front of each one is a message. The last row is the deployment
// row, set apart because it is not a layer of the running product.
const layers = [
  { key: 'interface', credit: 'React, TypeScript' },
  { key: 'api', credit: 'Go' },
  { key: 'data', credit: 'PostgreSQL' },
  { key: 'notifications', credit: 'Discord webhook' },
  {
    key: 'shippedWith',
    credit: 'Docker, GitHub Actions, Terraform, Azure Container Apps',
  },
] as const;

// Hands a chapter its own kit: it may place only the blocks its skeleton
// entry lists and only the ladders that link the proof targets it declares.
// Each block is built once for the page; each ladder is built as the chapter
// asks for it, and its place in the chapter sets its entrance stagger.
function renderChapter<K extends ChapterId>(
  id: K,
  content: CaseStudyContent,
  blocks: Record<BlockId, ReactNode>,
  ladder: (entry: LadderEntry<ProofTargetId>, index: number) => ReactNode,
): ChapterBody {
  let placed = 0;
  const kit: ChapterKit<K> = {
    block: (name) => blocks[name as BlockId],
    ladder: (entry) => ladder(entry as LadderEntry<ProofTargetId>, placed++),
  };
  return content.chapters[id](kit);
}

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/projects/drop-tracker'>): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'CaseStudy' });

  // Never an openGraph object here: it would replace the layout's.
  return {
    title: t('metaTitle'),
    description: t('metaDescription'),
    alternates: pageAlternates(locale, '/projects/drop-tracker'),
  };
}

export default async function DropTrackerCaseStudyPage({
  params,
}: PageProps<'/[locale]/projects/drop-tracker'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const [t, proof, demo, format] = await Promise.all([
    getTranslations('CaseStudy'),
    getTranslations('Proof'),
    getTranslations('DropTracker'),
    getFormatter({ locale }),
  ]);
  const content: CaseStudyContent = contents[locale];
  const tags = richTags(locale);

  // One pinned link: its name is the path, then its role, then where it goes,
  // built as the homepage builds a hint.
  const entryLink = (
    target: ProofTargetId,
    role: 'designRecord' | 'fix' | 'regressionTest' | 'workflow',
  ) => {
    const { repo, path } = proofTargets[target];
    const hint = `${t(`roles.${role}`)}${proof('where', {
      target: hintTarget(repo),
    })} ${proof('newTab')}`;

    return (
      <ProofLink href={proofUrl(target)} hint={hint}>
        <span className={styles.path} translate="no">
          {path}
        </span>
      </ProofLink>
    );
  };

  // One ladder: the entry's rows and its pinned links. A decision shows its
  // record line and one link to the record; a bug shows its fixed file and
  // then its regression test, and a How it was found row only when the entry
  // carries one.
  const ladder = (entry: LadderEntry<ProofTargetId>, index: number) => {
    if (entry.kind === 'bug') {
      return (
        <Ladder
          title={entry.title}
          rows={[
            { key: 'symptom', label: t('ladder.symptom'), body: entry.symptom },
            { key: 'cause', label: t('ladder.cause'), body: entry.cause },
            { key: 'fix', label: t('ladder.fix'), body: entry.fix },
            {
              key: 'guarded',
              label: t('ladder.guarded'),
              body: entry.guarded,
            },
            ...(entry.found === undefined
              ? []
              : [
                  {
                    key: 'found',
                    label: t('ladder.found'),
                    body: entry.found,
                  },
                ]),
          ]}
          links={
            <>
              {entryLink(entry.fixTarget, 'fix')}
              {entryLink(entry.testTarget, 'regressionTest')}
            </>
          }
          index={index}
        />
      );
    }

    return (
      <Ladder
        title={entry.title}
        record={t('record', { number: entry.record })}
        rows={[
          { key: 'problem', label: t('ladder.problem'), body: entry.problem },
          { key: 'choice', label: t('ladder.choice'), body: entry.choice },
          {
            key: 'tradeOff',
            label: t('ladder.tradeOff'),
            body: entry.tradeOff,
          },
        ]}
        links={entryLink(entry.target, 'designRecord')}
        index={index}
      />
    );
  };

  // The demo is the homepage's own: same recording, poster, label, failure
  // line and description. The deluxe alert is not placed here.
  const blocks: Record<BlockId, ReactNode> = {
    video: (
      <div className={styles.block} data-entrance-item>
        <DemoMedia
          title={demo('videoTitle')}
          label={demo('posterLabel')}
          errorText={demo('videoError')}
          summary={demo('descriptionSummary')}
          description={demo('description')}
        />
      </div>
    ),
    layers: (
      <div className={styles.block} data-entrance-item>
        <LayerList
          label={t('layersLabel')}
          rows={layers.map(({ key, credit }) => ({
            key,
            role: t.rich(`layers.${key}`, tags),
            credit,
            deploy: key === 'shippedWith',
          }))}
        />
      </div>
    ),
    pipeline: (
      <PipelineDiagram
        intro={t('pipeline.intro')}
        stageLabels={
          Object.fromEntries(
            stages.map((stage) => [stage, t(`pipeline.stages.${stage}`)]),
          ) as Record<StageId, string>
        }
        when={{
          build: t.rich('pipeline.when.build', tags),
          release: t.rich('pipeline.when.release', tags),
          deploy: t.rich('pipeline.when.deploy', tags),
        }}
        after={t('pipeline.after')}
        formatList={(items) => format.list(items, { type: 'conjunction' })}
        proof={entryLink('ciPipeline', 'workflow')}
        drawing={{
          checks: t('pipeline.stages.checks'),
          security: t('pipeline.stages.security'),
          db: t('pipeline.stages.db'),
          pr: t('pipeline.prDrawing'),
          releaseGate: t('pipeline.gates.release').split('\n'),
          deployGate: t('pipeline.gates.deploy').split('\n'),
        }}
      />
    ),
    deployGuard: (
      <Excerpt
        excerpt={excerpts.deployGuard}
        label={t.rich('excerpt', {
          ...tags,
          file: proofTargets[excerpts.deployGuard.target].path,
          from: excerpts.deployGuard.startLine,
          to:
            excerpts.deployGuard.startLine +
            excerpts.deployGuard.lines.length -
            1,
        })}
        proof={entryLink(excerpts.deployGuard.target, 'workflow')}
      />
    ),
    ending: (
      <div className={styles.ending} data-entrance-item>
        <ProofLink
          className={`${styles.pill} ${styles.primary}`}
          href={repoUrl('drop-tracker')}
          hint={`${proof('repoAt', { repo: 'drop-tracker' })} ${proof('newTab')}`}
        >
          {t('repo')}
        </ProofLink>
        <InternalLink
          className={`${styles.pill} ${styles.secondary}`}
          href="/#contact"
        >
          {t('contact')}
        </InternalLink>
      </div>
    ),
  };

  return (
    <main id="main" className={styles.cs}>
      <InternalLink href="/" className={styles.back}>
        <span className={styles.glyph} aria-hidden="true">
          ←
        </span>
        {t('back')}
      </InternalLink>
      <h1 className={styles.title} translate="no">
        {t('title')}
      </h1>
      <p className={styles.summary}>{content.summary}</p>

      <dl className={styles.facts}>
        <div className={styles.stack}>
          <dt>{t('facts.stack')}</dt>
          <dd translate="no">
            React, TypeScript, Go, PostgreSQL, Docker, Terraform, Azure
          </dd>
        </div>
        <div>
          <dt>{t('facts.code')}</dt>
          <dd>
            <ProofLink
              href={repoUrl('drop-tracker')}
              hint={`${proof('repoAt', { repo: 'drop-tracker' })} ${proof('newTab')}`}
            >
              <span translate="no">danielrpof/drop-tracker</span>
            </ProofLink>
          </dd>
        </div>
        <div>
          <dt>{t('facts.reading')}</dt>
          <dd>{t('facts.minutes', { minutes: content.readingMinutes })}</dd>
        </div>
      </dl>

      <Tracklist
        label={t('chaptersLabel')}
        variant="chapters"
        items={chapters.map(({ id, key }) => ({
          id,
          label: t.rich(`chapters.${key}`, tags),
        }))}
      />

      {chapters.map(({ id, key }, i) => {
        const { intro, body } = renderChapter(id, content, blocks, ladder);

        return (
          <Chapter
            key={id}
            id={id}
            number={i + 1}
            title={t.rich(`chapters.${key}`, tags)}
            intro={intro}
            entrance={i > 0}
          >
            {body}
          </Chapter>
        );
      })}
    </main>
  );
}

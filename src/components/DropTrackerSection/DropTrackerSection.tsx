import Image, { getImageProps } from 'next/image';
import { getTranslations } from 'next-intl/server';
import { DropNotification } from '@/components/DropNotification/DropNotification';
import { InternalLink, ProofLink } from '@/components/ProofLink/ProofLink';
import { deluxeNotification } from '@/lib/deluxe-notification';
import { repoUrl } from '@/lib/proof-links';
import { DemoVideo } from './DemoVideo';
import styles from './DropTrackerSection.module.css';

// The credits are names of tools, never translated, so they live here and only
// the role in front of each one is a message.
const layers = [
  { key: 'interface', credit: 'React, TypeScript' },
  { key: 'api', credit: 'Go' },
  { key: 'data', credit: 'PostgreSQL' },
  { key: 'notifications', credit: 'Discord' },
  { key: 'shippedWith', credit: 'Docker, GitHub Actions, Terraform, Azure' },
] as const;

const tags = [
  'React',
  'TypeScript',
  'Go',
  'PostgreSQL',
  'Docker',
  'GitHub Actions',
  'Terraform',
  'Azure',
] as const;

const screenshots = [
  { key: 'watchlist', src: '/placeholders/watchlist.png' },
  { key: 'history', src: '/placeholders/history.png' },
] as const;

// Each cell carries its own entrance and nothing inside a cell moves on its
// own. The DOM order is the reading order at every width: the demo video and
// its text description, the alert, the screenshots, the layer diagram, then
// the tags and links. From 860px the grid places the cells side by side without
// changing that order. The last layer is the deployment row, set apart because
// it is not a layer of the running product.
export async function DropTrackerSection() {
  const [t, p, n] = await Promise.all([
    getTranslations('DropTracker'),
    getTranslations('Proof'),
    getTranslations('Notification'),
  ]);

  // The poster is optimised at a size Next already generates. The first
  // candidate of the source set is the 1x URL; the plain src is the 2x one.
  const { props: posterProps } = getImageProps({
    src: '/placeholders/poster.png',
    width: 1200,
    height: 675,
    quality: 75,
    alt: '',
  });
  const posterSrc = (posterProps.srcSet ?? posterProps.src)
    .split(',')[0]
    .trim()
    .split(' ')[0];

  return (
    <div className={styles.grid}>
      <div className={styles.videoBlock} data-entrance-item>
        <DemoVideo
          src="/placeholders/demo.webm"
          posterSrc={posterSrc}
          title={t('videoTitle')}
          label={t('posterLabel')}
          errorText={t('videoError')}
          placeholder
        />
        <details className={styles.description} data-placeholder="">
          <summary>{t('descriptionSummary')}</summary>
          <p>{t('description')}</p>
        </details>
      </div>
      <div className={styles.notif} data-entrance-item>
        <DropNotification
          eventType={deluxeNotification.eventType}
          marker={deluxeNotification.marker}
          title={deluxeNotification.title}
          artist={deluxeNotification.artist}
          detectedAt={deluxeNotification.detectedAt}
          placeholder={deluxeNotification.placeholder}
          extraFields={[
            {
              label: n('tracks'),
              value: n('tracksChange', {
                previous: deluxeNotification.previousTracks,
                current: deluxeNotification.currentTracks,
              }),
            },
          ]}
        />
      </div>
      <ul className={styles.shots} data-entrance-item>
        {screenshots.map(({ key, src }) => (
          <li key={key} className={styles.shot} data-placeholder="">
            <Image
              className={styles.shotImage}
              src={src}
              width={800}
              height={600}
              alt={t(`${key}Alt`)}
              loading="lazy"
              decoding="async"
              sizes="(min-width: 860px) 302px, 100vw"
            />
            <span className={styles.plate} aria-hidden="true">
              <span className={styles.plateName}>{t(`${key}Label`)}</span>
              <span className={styles.plateNote}>{t('screenshotSoon')}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className={styles.diagram} data-entrance-item>
        <ol className={styles.layers} aria-label={t('layersLabel')}>
          {layers.map(({ key, credit }) => (
            <li
              key={key}
              className={key === 'shippedWith' ? styles.deploy : undefined}
            >
              <span className={styles.role}>{t(`layers.${key}`)}</span>
              <span className={styles.credit} translate="no">
                {credit}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <div className={styles.meta} data-entrance-item>
        <ul className={styles.tags} aria-label={t('tagsLabel')}>
          {tags.map((tag) => (
            <li key={tag} translate="no">
              {tag}
            </li>
          ))}
        </ul>
        <div className={styles.links}>
          <InternalLink
            href="/projects/drop-tracker"
            className={styles.caseStudy}
          >
            {t('caseStudy')}
          </InternalLink>
          <ProofLink
            href={repoUrl('drop-tracker')}
            hint={`${p('repoAt', { repo: 'drop-tracker' })} ${p('newTab')}`}
          >
            {t('repo')}
          </ProofLink>
        </div>
      </div>
    </div>
  );
}

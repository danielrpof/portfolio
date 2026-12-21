import Image from 'next/image';
import { getTranslations } from 'next-intl/server';
import { DropNotification } from '@/components/DropNotification/DropNotification';
import { LayerList } from '@/components/LayerList/LayerList';
import { InternalLink, ProofLink } from '@/components/ProofLink/ProofLink';
import { deluxeNotification } from '@/lib/deluxe-notification';
import { demoMedia } from '@/lib/demo-media';
import { repoUrl } from '@/lib/proof-links';
import { DemoMedia } from './DemoMedia';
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

  return (
    <div className={styles.grid}>
      <div className={styles.videoBlock} data-entrance-item>
        <DemoMedia
          title={t('videoTitle')}
          label={t('posterLabel')}
          errorText={t('videoError')}
          summary={t('descriptionSummary')}
          description={t('description')}
        />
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
        {demoMedia.screenshots.map(({ key, src, width, height }) => (
          <li
            key={key}
            className={styles.shot}
            data-placeholder={demoMedia.placeholder ? '' : undefined}
          >
            <Image
              className={styles.shotImage}
              src={src}
              width={width}
              height={height}
              alt={t(`${key}Alt`)}
              loading="lazy"
              decoding="async"
              sizes="(min-width: 860px) 302px, 100vw"
            />
            <span className={styles.plate} aria-hidden="true">
              <span className={styles.plateName}>{t(`${key}Label`)}</span>
              {demoMedia.placeholder ? (
                <span className={styles.plateNote}>{t('screenshotSoon')}</span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      <div className={styles.diagram} data-entrance-item>
        <LayerList
          label={t('layersLabel')}
          rows={layers.map(({ key, credit }) => ({
            key,
            role: t(`layers.${key}`),
            credit,
            deploy: key === 'shippedWith',
          }))}
        />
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

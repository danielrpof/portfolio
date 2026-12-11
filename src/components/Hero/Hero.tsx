import type { ReactNode } from 'react';
import { getLocale, getTranslations } from 'next-intl/server';
import { DropNotification } from '@/components/DropNotification/DropNotification';
import { heroNotification } from '@/lib/hero-notification';
import { sections } from '@/lib/sections';
import { siteConfig } from '@/lib/site-config';
import { EmailLink } from './EmailLink';
import { HeroCover } from './HeroCover';
import { NeedleDropEnd } from './NeedleDropEnd';
import styles from './Hero.module.css';

// The DOM order is the reading order at every width: cover, pitch, calls to
// action, Tracklist, notification. From 860px the grid places the notification
// beside the cover, above the Tracklist, which runs across the bottom of the
// hero. The notification has nothing focusable, so tab order still matches.
// NeedleDropEnd renders nothing, so it adds no grid item.
export async function Hero({ tracklist }: { tracklist: ReactNode }) {
  const t = await getTranslations('Hero');
  const tc = await getTranslations('TopBar');
  const locale = await getLocale();

  return (
    <div className={styles.hero} data-hero>
      <HeroCover
        className={styles.coverArea}
        name={t('name')}
        tag={t('tag')}
        locale={locale}
      />
      <div className={styles.pitch}>
        <p className={styles.headline} data-hero-headline>
          {t('headline')}
        </p>
        <p className={styles.lede} data-hero-lede>
          {t('lede')}
        </p>
      </div>
      <div className={styles.ctas} data-hero-ctas>
        <div className={styles.buttons}>
          <a
            className={styles.primary}
            href={siteConfig.cv[locale]}
            target="_blank"
            rel="noopener"
            data-placeholder={siteConfig.placeholderCv ? '' : undefined}
          >
            {t('viewCv')}
            <span className="srOnly"> {tc('cvHint')}</span>
          </a>
          <a className={styles.secondary} href={`#${sections[0].id}`}>
            {t('seeDropTracker')}
          </a>
        </div>
        <ul className={styles.links} aria-label={t('linksLabel')}>
          <li>
            <a
              className={styles.textLink}
              href={siteConfig.social.github}
              translate="no"
            >
              {t('github')}
            </a>
            <span aria-hidden="true" className={styles.sep}>
              ·
            </span>
          </li>
          <li>
            <a
              className={styles.textLink}
              href={siteConfig.social.linkedin}
              translate="no"
            >
              {t('linkedin')}
            </a>
            <span aria-hidden="true" className={styles.sep}>
              ·
            </span>
          </li>
          <li>
            <EmailLink
              className={styles.textLink}
              label={t('email')}
              fallbackHref={`#${sections[5].id}`}
            />
          </li>
        </ul>
      </div>
      <div className={styles.tracks}>{tracklist}</div>
      <div className={styles.notif} data-hero-notif>
        <DropNotification
          eventType={heroNotification.eventType}
          marker={heroNotification.marker}
          title={heroNotification.title}
          artist={heroNotification.artist}
          detectedAt={heroNotification.detectedAt}
          pulse
          body={t.rich('notificationBody', {
            title: heroNotification.title,
            watched: heroNotification.watched,
            name: (chunks) => <span translate="no">{chunks}</span>,
          })}
        />
      </div>
      <NeedleDropEnd />
    </div>
  );
}

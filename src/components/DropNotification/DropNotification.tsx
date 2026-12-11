import type { ReactNode } from 'react';
import { getLocale, getTranslations } from 'next-intl/server';
import { formatDetectedDate } from '@/lib/format-detected-date';
import styles from './DropNotification.module.css';

// The event vocabulary the product stores for each alert.
export type DropEventType = 'new_release' | 'guest_feature' | 'deluxe_change';

export type DropNotificationProps = {
  eventType: DropEventType;
  marker: string;
  title: string;
  artist: string;
  body?: ReactNode;
  detectedAt: string;
  releaseDate?: string;
  extraFields?: { label: string; value: ReactNode }[];
  pulse?: boolean;
  placeholder?: boolean;
};

// A text-only rendering of one drop-tracker alert, shared by later sections.
// Only the hero passes `pulse`, which marks the dot as the intro's last element.
// `body` is optional: an alert without one shows no paragraph. `placeholder`
// marks stand-in data so it can never pass for a real alert: the card carries
// a visible note saying so.
// Fields follow the alert's own order: Artist, extra fields, Release date, Type.
export async function DropNotification({
  eventType,
  marker,
  title,
  artist,
  body,
  detectedAt,
  releaseDate,
  extraFields,
  pulse = false,
  placeholder = false,
}: DropNotificationProps) {
  const t = await getTranslations('Notification');
  const locale = await getLocale();

  return (
    <article
      className={styles.card}
      aria-label={t(`labels.${eventType}`)}
      data-placeholder={placeholder ? '' : undefined}
    >
      {placeholder ? (
        <p className={styles.placeholderNote}>{t('placeholderNote')}</p>
      ) : null}
      <p className={styles.titleRow}>
        <span
          className={styles.dot}
          aria-hidden="true"
          data-needle-last={pulse ? '' : undefined}
        />
        <span aria-hidden="true">{marker}</span>
        <span className={styles.title} translate="no">
          {title}
        </span>
      </p>
      {body ? <p className={styles.body}>{body}</p> : null}
      <dl className={styles.fields}>
        <div>
          <dt>{t('artist')}</dt>
          <dd translate="no">{artist}</dd>
        </div>
        {extraFields?.map((field, index) => (
          <div key={`${index}-${field.label}`}>
            <dt>{field.label}</dt>
            <dd>{field.value}</dd>
          </div>
        ))}
        {releaseDate ? (
          <div>
            <dt>{t('releaseDate')}</dt>
            <dd>
              <time dateTime={releaseDate}>
                {formatDetectedDate(releaseDate, locale)}
              </time>
            </dd>
          </div>
        ) : null}
        <div>
          <dt>{t('type')}</dt>
          <dd>{t(`types.${eventType}`)}</dd>
        </div>
      </dl>
      <p className={styles.footer}>
        {t.rich('detected', {
          date: formatDetectedDate(detectedAt, locale),
          time: (chunks) => <time dateTime={detectedAt}>{chunks}</time>,
        })}
      </p>
    </article>
  );
}

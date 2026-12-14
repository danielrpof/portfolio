import { getLocale, getTranslations } from 'next-intl/server';
import { EmailLink } from '@/components/Hero/EmailLink';
import { ProofLink } from '@/components/ProofLink/ProofLink';
import { siteConfig } from '@/lib/site-config';
import styles from './Contact.module.css';
import { ContactForm, type ContactStrings } from './ContactForm';
import { LIMITS } from './validate';

// The form block and the Direct links are two entrance cells in reading order:
// the form first at every width, the links beside it from 860px. Every string
// is built here so the client form needs no translation runtime.
export async function Contact() {
  const [t, p, locale] = await Promise.all([
    getTranslations('Contact'),
    getTranslations('Proof'),
    getLocale(),
  ]);

  const strings: ContactStrings = {
    hint: t('hint'),
    privacy: t('privacy'),
    labels: {
      name: t('fields.name'),
      email: t('fields.email'),
      message: t('fields.message'),
    },
    errors: {
      name: {
        empty: t('errors.name.empty'),
        tooLong: t('errors.name.tooLong', { max: LIMITS.name }),
      },
      email: {
        empty: t('errors.email.empty'),
        malformed: t('errors.email.malformed'),
        characters: t('errors.email.characters'),
        tooLong: t('errors.email.tooLong', { max: LIMITS.email }),
      },
      message: {
        empty: t('errors.message.empty'),
        tooLong: t('errors.message.tooLong', { max: LIMITS.message }),
      },
    },
    send: t('send'),
    sending: t('sending'),
    replyTime: t('replyTime'),
    failure: t('failure'),
    rejected: t('rejected'),
    // The raw template, so the name slot is still there for the form to fill.
    thanksTitle: t.raw('thanks.title') as string,
    another: t('thanks.another'),
    honeypotLabel: t('honeypotLabel'),
  };

  return (
    <div className={styles.layout}>
      <div className={styles.formBlock} data-entrance-item>
        <ContactForm locale={locale} strings={strings} />
      </div>
      <div className={styles.direct} data-entrance-item>
        <h3 className={styles.directHeading}>{t('direct.heading')}</h3>
        <ul className={styles.directList}>
          <li>
            <EmailLink
              className={styles.directLink}
              label={t('direct.email')}
              fallbackHref="#contact"
            />
          </li>
          <li>
            <ProofLink href={siteConfig.social.linkedin} hint={p('newTab')}>
              <span translate="no">{t('direct.linkedin')}</span>
            </ProofLink>
          </li>
          <li>
            <ProofLink href={siteConfig.social.github} hint={p('newTab')}>
              <span translate="no">{t('direct.github')}</span>
            </ProofLink>
          </li>
        </ul>
      </div>
    </div>
  );
}

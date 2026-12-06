import { getTranslations } from 'next-intl/server';
import { footerMessageKey, getDeployInfo } from '@/lib/deploy-info';
import { siteConfig } from '@/lib/site-config';
import styles from './Footer.module.css';

// Read at build time during prerender; not a request-time API, so the static
// guard on the locale layout stays satisfied.
export async function Footer() {
  const t = await getTranslations('Footer');
  const info = getDeployInfo(
    {
      VERCEL_ENV: process.env.VERCEL_ENV,
      VERCEL_GIT_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA,
    },
    siteConfig.repoUrl,
  );

  return (
    <footer className={`wrap ${styles.footer}`}>
      <p>
        {info.kind === 'local'
          ? t('local')
          : t.rich(footerMessageKey(info), {
              shortSha: info.shortSha,
              sha: (chunks) => (
                <a href={info.commitUrl}>
                  <code translate="no">{chunks}</code>
                </a>
              ),
            })}
      </p>
    </footer>
  );
}

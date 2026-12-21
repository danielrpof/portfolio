// The 404 page for every address no route matches. The only root layout sits in
// the dynamic locale segment, so a catch-all inside it cannot render a styled
// page with a real body (docs/adr/0005-one-not-found-page-in-both-languages.md).
// This file skips every layout, so it returns the whole document and reads both
// message files directly instead of going through a provider.
import type { Metadata } from 'next';
import { chillax, satoshi } from '@/app/fonts';
import { Grooves } from '@/components/Grooves/Grooves';
import { NotFound } from '@/components/NotFound/NotFound';
import styles from '@/components/NotFound/NotFound.module.css';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import './globals.css';

export const metadata: Metadata = {
  title: `${en.NotFound.title} · ${es.NotFound.title}`,
};

export default function GlobalNotFound() {
  return (
    <html lang="en" className={`${chillax.variable} ${satoshi.variable}`}>
      <body>
        <div className="shell">
          <header className={styles.header}>
            <div className="wrap">
              {/* A full request on purpose: the proxy picks the visitor's language. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/" className={styles.wordmark} translate="no">
                {en.TopBar.wordmark}
              </a>
            </div>
          </header>
          <main id="main" className={styles.page}>
            <div className={styles.frame}>
              <Grooves />
              <div className={`wrap ${styles.languages}`}>
                <NotFound
                  lang="en"
                  headingLevel={1}
                  strings={en.NotFound}
                  homeHref="/en"
                  caseStudyHref="/en/projects/drop-tracker"
                />
                <NotFound
                  lang="es"
                  headingLevel={2}
                  strings={es.NotFound}
                  homeHref="/es"
                  caseStudyHref="/es/projects/drop-tracker"
                />
              </div>
            </div>
          </main>
        </div>
      </body>
    </html>
  );
}

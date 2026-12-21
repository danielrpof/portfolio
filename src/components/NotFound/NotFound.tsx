// One language block of the 404 page: label, heading, sentence and two plain
// links. A server component with no script; the page that holds it has no
// provider, so the strings and the links arrive as props.
import styles from './NotFound.module.css';

export type NotFoundStrings = {
  label: string;
  title: string;
  body: string;
  home: string;
  caseStudy: string;
};

type NotFoundProps = {
  lang: 'en' | 'es';
  headingLevel: 1 | 2;
  strings: NotFoundStrings;
  homeHref: string;
  caseStudyHref: string;
};

export function NotFound({
  lang,
  headingLevel,
  strings,
  homeHref,
  caseStudyHref,
}: NotFoundProps) {
  const Heading = headingLevel === 1 ? 'h1' : 'h2';
  return (
    <section lang={lang} className={styles.content}>
      <p className={styles.label}>{strings.label}</p>
      <Heading className={styles.title}>{strings.title}</Heading>
      <p className={styles.body}>{strings.body}</p>
      <ul className={styles.links}>
        <li>
          <a href={homeHref} className={styles.link}>
            {strings.home}
          </a>
        </li>
        <li>
          <a href={caseStudyHref} className={styles.link}>
            {strings.caseStudy}
          </a>
        </li>
      </ul>
    </section>
  );
}

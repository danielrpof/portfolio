import type { ReactNode } from 'react';
import { chapterHeadingId, type ChapterId } from '@/lib/case-study-chapters';
import styles from './Chapter.module.css';

// One chapter of the case study: the same entrance attributes as a homepage
// section, with the chapter number hanging beside the title. The page's
// reading grid places it, so there is no wrapper of its own. A chapter that
// starts inside the first screen passes `entrance={false}`: its introduction
// is the largest text there, so holding it back until the page hydrates would
// delay the largest paint.
export function Chapter({
  id,
  number,
  title,
  intro,
  entrance = true,
  children,
}: {
  id: ChapterId;
  number: number;
  title: ReactNode;
  intro: ReactNode;
  entrance?: boolean;
  children?: ReactNode;
}) {
  const headingId = chapterHeadingId(id);

  return (
    <section
      id={id}
      aria-labelledby={headingId}
      data-entrance={entrance ? '' : undefined}
      className={styles.chapter}
    >
      <div
        className={styles.headingMask}
        data-entrance-mask={entrance ? '' : undefined}
      >
        <h2
          id={headingId}
          tabIndex={-1}
          data-entrance-heading={entrance ? '' : undefined}
          className={styles.heading}
        >
          <span className={styles.number} aria-hidden="true">
            {number}
          </span>
          <span>{title}</span>
        </h2>
      </div>
      <p
        className={styles.intro}
        data-entrance-intro={entrance ? '' : undefined}
      >
        {intro}
      </p>
      {children}
    </section>
  );
}

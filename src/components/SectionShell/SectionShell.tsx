import type { ReactNode } from 'react';
import { headingId, type SectionId } from '@/lib/sections';
import styles from './SectionShell.module.css';

type SectionShellProps = {
  id: SectionId;
  title: string;
  intro: string;
  children?: ReactNode;
};

export function SectionShell({
  id,
  title,
  intro,
  children,
}: SectionShellProps) {
  return (
    <section
      id={id}
      aria-labelledby={headingId(id)}
      data-entrance
      className={styles.section}
    >
      <div className="wrap">
        <div className={styles.headingMask} data-entrance-mask>
          <h2 id={headingId(id)} tabIndex={-1} data-entrance-heading>
            {title}
          </h2>
        </div>
        <p className={styles.intro} data-entrance-intro>
          {intro}
        </p>
        {children}
      </div>
    </section>
  );
}

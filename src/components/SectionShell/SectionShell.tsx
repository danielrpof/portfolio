import type { ReactNode } from 'react';
import { headingId, type SectionId } from '@/lib/sections';
import styles from './SectionShell.module.css';

type SectionShellProps = {
  id: SectionId;
  title: string;
  intro: string;
  // How far the content sits under the intro: 'prose' is the tighter offset
  // for running text, the default suits blocks and grids.
  offset?: 'prose';
  // Marks the intro as stand-in copy that still awaits the owner's sign-off.
  introPlaceholder?: boolean;
  children?: ReactNode;
};

export function SectionShell({
  id,
  title,
  intro,
  offset,
  introPlaceholder,
  children,
}: SectionShellProps) {
  const hasContent = children !== null && children !== undefined;

  return (
    <section
      id={id}
      aria-labelledby={headingId(id)}
      data-entrance
      className={
        hasContent ? styles.section : `${styles.section} ${styles.empty}`
      }
    >
      <div className="wrap">
        <div className={styles.headingMask} data-entrance-mask>
          <h2 id={headingId(id)} tabIndex={-1} data-entrance-heading>
            {title}
          </h2>
        </div>
        <p
          className={styles.intro}
          data-entrance-intro
          data-placeholder={introPlaceholder ? '' : undefined}
        >
          {intro}
        </p>
        {hasContent ? (
          <div
            className={
              offset === 'prose' ? styles.contentProse : styles.content
            }
          >
            {children}
          </div>
        ) : null}
      </div>
    </section>
  );
}

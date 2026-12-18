import type { ReactNode } from 'react';
import styles from './Tracklist.module.css';

// Numbered anchor links, in the given order. The number is part of the link
// text, so the accessible name contains the visible label. The `chapters`
// variant is the table of contents of a long page: a wrapping grid that sits
// under the page header instead of at the foot of a section.
export function Tracklist({
  label,
  items,
  variant,
}: {
  label: string;
  items: readonly { id: string; label: ReactNode }[];
  variant?: 'chapters';
}) {
  const chapters = variant === 'chapters';

  return (
    <nav
      aria-label={label}
      className={chapters ? styles.navChapters : styles.nav}
    >
      <ol className={chapters ? styles.listChapters : styles.list}>
        {items.map(({ id, label: name }, i) => (
          <li key={id}>
            <a
              href={`#${id}`}
              className={chapters ? styles.linkChapters : styles.link}
            >
              <span className={styles.number}>{i + 1}</span>
              <span className={styles.name}>{name}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

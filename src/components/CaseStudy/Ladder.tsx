import { Fragment, type CSSProperties, type ReactNode } from 'react';
import styles from './Ladder.module.css';

// A labelled ladder: a title, an optional record line, rows of a label over
// its text, and a row of links. It is one entrance item; `index` is its place
// among the ladders of its chapter, which sets the stagger.
export function Ladder({
  title,
  record,
  rows,
  links,
  index,
}: {
  title: ReactNode;
  record?: ReactNode;
  rows: readonly { key: string; label: ReactNode; body: ReactNode }[];
  links: ReactNode;
  index: number;
}) {
  return (
    <article
      className={styles.ladder}
      data-entrance-item
      style={{ '--i': index } as CSSProperties}
    >
      <h3 className={styles.title}>{title}</h3>
      {record ? <p className={styles.record}>{record}</p> : null}
      <dl className={styles.rows}>
        {rows.map(({ key, label, body }) => (
          <Fragment key={key}>
            <dt>{label}</dt>
            <dd>{body}</dd>
          </Fragment>
        ))}
      </dl>
      <div className={styles.links}>{links}</div>
    </article>
  );
}

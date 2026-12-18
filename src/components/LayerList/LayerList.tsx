import type { ReactNode } from 'react';
import styles from './LayerList.module.css';

// The connected list of a product's layers. Each row is a role and the names
// of the tools behind it; the names are never translated. The last row can be a
// deployment row, set apart because it is not a layer of the running product.
export function LayerList({
  label,
  rows,
}: {
  label: string;
  rows: readonly {
    key: string;
    role: ReactNode;
    credit: string;
    deploy?: boolean;
  }[];
}) {
  return (
    <ol className={styles.layers} aria-label={label}>
      {rows.map(({ key, role, credit, deploy }) => (
        <li key={key} className={deploy ? styles.deploy : undefined}>
          <span className={styles.role}>{role}</span>
          <span className={styles.credit} translate="no">
            {credit}
          </span>
        </li>
      ))}
    </ol>
  );
}

import type { CSSProperties, ReactNode } from 'react';
import type { Excerpt as ExcerptData } from '@/lib/excerpts';
import styles from './Excerpt.module.css';

const leadingSpace = (line: string) => (/^[ \t]*/.exec(line) ?? [''])[0].length;

// Source lines quoted from a file at the pin: the label above, the lines with
// their real line numbers, then the link to the file. The stored lines stay
// verbatim; only their common leading indentation is dropped here, so the
// quote starts at the left edge. The numbers are drawn by CSS and carry empty
// alternative text, so a screen reader reads the code and not the numbers.
export function Excerpt({
  excerpt,
  label,
  proof,
}: {
  excerpt: ExcerptData;
  label: ReactNode;
  proof: ReactNode;
}) {
  const { lines, emphasis, startLine } = excerpt;
  const indent = Math.min(
    ...lines.filter((line) => line.trim() !== '').map(leadingSpace),
  );
  const digits = String(startLine + lines.length - 1).length;

  return (
    <figure className={styles.excerpt} data-entrance-item>
      <figcaption className={styles.label}>{label}</figcaption>
      <pre
        className={styles.code}
        lang="en"
        translate="no"
        style={
          {
            '--line-start': startLine - 1,
            '--digits': digits,
          } as CSSProperties
        }
      >
        {lines.map((line, index) => (
          <span
            key={startLine + index}
            className={styles.line}
            data-emphasis={emphasis.includes(index) ? '' : undefined}
          >
            {line.slice(Number.isFinite(indent) ? indent : 0)}
          </span>
        ))}
      </pre>
      <div className={styles.proof}>{proof}</div>
    </figure>
  );
}

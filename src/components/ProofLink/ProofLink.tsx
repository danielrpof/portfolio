import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import styles from './ProofLink.module.css';

const startsWithPunctuation = /^[,;:.!?]/;

// An external link into code on GitHub, opened in a new tab. The accessible
// name is the visible text followed by the hint, which the caller builds from
// the where-it-goes and new-tab messages. A hint that starts with punctuation
// (the messages start with a comma) attaches to the label; any other hint is
// set apart by a space. The hint is hidden by size, not by position: a hidden
// box taken out of the flow makes browsers put a space before it in the name.
// The arrow comes last and is hidden from assistive technology, so it stays on
// the last line when the label wraps and never lands inside the name. A caller
// may add one class for what is particular to its place.
export function ProofLink({
  href,
  children,
  hint,
  className,
}: {
  href: string;
  children: ReactNode;
  hint: string;
  className?: string;
}) {
  return (
    <a
      className={className ? `${styles.link} ${className}` : styles.link}
      href={href}
      target="_blank"
      rel="noopener"
    >
      <span>
        {children}
        <span className={styles.hint}>
          {startsWithPunctuation.test(hint) ? hint : ` ${hint}`}
        </span>
        <span className={styles.arrow} aria-hidden="true">
          ↗
        </span>
      </span>
    </a>
  );
}

// A link inside the site: same style, same tab, so no arrow and no hint. A
// caller may add one class for what is particular to its place.
export function InternalLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link
      className={className ? `${styles.link} ${className}` : styles.link}
      href={href}
    >
      {children}
    </Link>
  );
}

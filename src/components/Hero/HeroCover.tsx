import type { CSSProperties } from 'react';
import { splitName } from '@/lib/split-name';
import styles from './HeroCover.module.css';

type HeroCoverProps = {
  name: string;
  tag: string;
  locale: string;
  className?: string;
};

// The record behind the sleeve and the stripes on it are decoration only.
// The name as cover art. Screen readers get the whole name once from the
// hidden span; the visible letters are aria-hidden and carry their reading
// order in --i, so a later set-in can run left to right without any script.
export function HeroCover({ name, tag, locale, className }: HeroCoverProps) {
  const words = splitName(name, locale);

  return (
    <div className={className ? `${styles.slot} ${className}` : styles.slot}>
      <div className={styles.record} aria-hidden="true" data-hero-record>
        <div className={styles.disc}>
          <span className={styles.label}>
            <span className={styles.initials}>DR</span>
          </span>
        </div>
      </div>
      <div className={styles.cover} data-hero-cover>
        <div className={styles.stripes} aria-hidden="true" data-hero-stripes>
          <i />
          <i />
          <i />
          <i />
        </div>
        <h1 className={styles.name} translate="no">
          <span className="srOnly">{name}</span>
          <span aria-hidden="true" data-hero-letters className={styles.letters}>
            {words.map((word, w) => (
              <span key={w} className={styles.word}>
                {word.letters.map((letter) => (
                  <span
                    key={letter.index}
                    className={styles.ch}
                    style={{ '--i': letter.index } as CSSProperties}
                  >
                    {letter.char}
                  </span>
                ))}
              </span>
            ))}
          </span>
        </h1>
        <p className={styles.tag} data-hero-tag>
          {tag}
        </p>
      </div>
    </div>
  );
}

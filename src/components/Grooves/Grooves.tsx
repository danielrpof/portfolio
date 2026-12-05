import styles from './Grooves.module.css';

const RING_COUNT = 14;

// Static concentric rings for the hero frame, anchored to its top-right at
// every width. Server-rendered markup only: no script, no animation.
export function Grooves() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      data-grooves
      className={styles.grooves}
      viewBox="0 0 1600 900"
      preserveAspectRatio="xMaxYMin slice"
    >
      {Array.from({ length: RING_COUNT }, (_, i) => (
        <circle
          key={i}
          cx="1472"
          cy="135"
          r={220 + 46 * i}
          fill="none"
          stroke="currentColor"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
          strokeOpacity={Number((0.05 - 0.003 * i).toFixed(3))}
        />
      ))}
    </svg>
  );
}

'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type FocusEvent,
} from 'react';
import { headingId, type SectionId } from '@/lib/sections';
import styles from './NowViewingBar.module.css';

export type NowViewingItem = {
  id: SectionId;
  title: string;
  number: number;
  count: string;
  // The full accessible name, e.g. "Now viewing: Skills, 4 of 6".
  name: string;
};

type Props = {
  prefix: string;
  listLabel: string;
  items: readonly NowViewingItem[];
};

// The line, as a share of the viewport height, that decides which section is
// current and when the bar appears.
const LINE = 0.45;
// Timeout fallbacks run this long after the CSS duration, in case a
// transitionend never arrives.
const FALLBACK_SLACK_MS = 50;

const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Reads a millisecond duration token from CSS so the hide timers follow it.
function durationToken(name: string, fallback: number) {
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  const value = Number.parseFloat(raw);
  if (Number.isNaN(value)) return fallback;
  return raw.endsWith('ms') ? value : value * 1000;
}

export function NowViewingBarClient({ prefix, listLabel, items }: Props) {
  const listId = useId();
  // `visible` is the target; `shown` stays true until the exit has finished,
  // so the bar is interactive exactly while it is painted.
  const [visible, setVisible] = useState(false);
  const [shown, setShown] = useState(false);
  const [current, setCurrent] = useState(0);
  const [swap, setSwap] = useState(false);
  const [open, setOpen] = useState(false);
  const [listShown, setListShown] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rowRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const progressRef = useRef<HTMLSpanElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);
  const knobRef = useRef<HTMLSpanElement>(null);
  const currentRef = useRef(0);

  const closeList = useCallback(() => {
    setOpen(false);
    if (prefersReducedMotion()) setListShown(false);
  }, []);

  // One passive scroll and resize listener, throttled to a frame. It writes
  // only transforms and sets state when visibility or the section changes.
  useEffect(() => {
    let frame = 0;
    let isVisible = false;
    let index = 0;
    let trackWidth = 0;
    let knobWidth = 0;

    const writeProgress = () => {
      const fill = fillRef.current;
      const knob = knobRef.current;
      if (!fill || !knob) return;
      const range = document.documentElement.scrollHeight - window.innerHeight;
      const p =
        range > 0 ? Math.min(Math.max(window.scrollY / range, 0), 1) : 0;
      fill.style.transform = `scaleX(${p})`;
      knob.style.transform = `translate(${p * trackWidth - knobWidth / 2}px, -50%)`;
    };

    const update = () => {
      frame = 0;
      const line = window.innerHeight * LINE;
      const marker = document.querySelector('[data-hero-end]');
      const nextVisible =
        marker !== null && marker.getBoundingClientRect().top <= line;

      let nextIndex = 0;
      items.forEach(({ id }, i) => {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= line) nextIndex = i;
      });
      if (
        window.scrollY + window.innerHeight >=
        document.documentElement.scrollHeight - 2
      ) {
        nextIndex = items.length - 1;
      }

      if (nextIndex !== index) {
        // The label only swaps while the bar is already on screen.
        setSwap(isVisible);
        setCurrent(nextIndex);
        currentRef.current = nextIndex;
        index = nextIndex;
      }
      if (nextVisible !== isVisible) {
        isVisible = nextVisible;
        setVisible(nextVisible);
        if (nextVisible) {
          setShown(true);
        } else {
          setOpen(false);
          if (prefersReducedMotion()) {
            setShown(false);
            setListShown(false);
          }
        }
      }
      writeProgress();
    };

    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(update);
    };

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });

    const track = progressRef.current;
    const knob = knobRef.current;
    const observer = new ResizeObserver(() => {
      trackWidth = track?.getBoundingClientRect().width ?? 0;
      knobWidth = knob?.getBoundingClientRect().width ?? 0;
      writeProgress();
    });
    if (track) observer.observe(track);

    schedule();

    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      observer.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [items]);

  // Hiding: the bar stays interactive until its exit transition has ended.
  useEffect(() => {
    if (visible || !shown) return;
    const bar = barRef.current;
    const done = () => setShown(false);
    const onEnd = (event: TransitionEvent) => {
      if (event.target === bar && event.propertyName === 'transform') done();
    };
    bar?.addEventListener('transitionend', onEnd);
    const timer = window.setTimeout(
      done,
      durationToken('--dur-exit', 200) + FALLBACK_SLACK_MS,
    );
    return () => {
      bar?.removeEventListener('transitionend', onEnd);
      window.clearTimeout(timer);
    };
  }, [visible, shown]);

  // Same pattern for the list, using its own close duration.
  useEffect(() => {
    if (open || !listShown) return;
    const list = listRef.current;
    const done = () => setListShown(false);
    const onEnd = (event: TransitionEvent) => {
      if (event.target === list && event.propertyName === 'opacity') done();
    };
    list?.addEventListener('transitionend', onEnd);
    const timer = window.setTimeout(
      done,
      durationToken('--dur-fast', 150) + FALLBACK_SLACK_MS,
    );
    return () => {
      list?.removeEventListener('transitionend', onEnd);
      window.clearTimeout(timer);
    };
  }, [open, listShown]);

  // Opening moves focus to the current row.
  useEffect(() => {
    if (open) rowRefs.current[currentRef.current]?.focus();
  }, [open]);

  // A press outside the bar and list closes the list and returns focus to the
  // button. The listener exists only while the list is open. A press on
  // non-focusable content blurs the page after this handler runs, so focus is
  // restored on the next frame unless the press landed on something focusable.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        rootRef.current?.contains(event.target)
      ) {
        return;
      }
      buttonRef.current?.focus();
      closeList();
      requestAnimationFrame(() => {
        const active = document.activeElement;
        if (!active || active === document.body) buttonRef.current?.focus();
      });
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, closeList]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape' || !open) return;
    // Focus moves first, so it never drops to <body> when the rows go inert.
    buttonRef.current?.focus();
    closeList();
  };

  // A press inside the root can blur the focused row with a null
  // `relatedTarget` (Safari and Firefox on macOS do not focus a button on
  // click, and the list padding is not focusable). That blur must not close
  // the list, or the button's own click would reopen it. The flag lasts only
  // for the press that set it.
  const pressInside = useRef(false);
  const pressTimer = useRef(0);

  useEffect(() => () => window.clearTimeout(pressTimer.current), []);

  const onPointerDown = () => {
    pressInside.current = true;
    window.clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(() => {
      pressInside.current = false;
    }, 0);
  };

  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!open || pressInside.current) return;
    const next = event.relatedTarget;
    if (!(next instanceof Node && rootRef.current?.contains(next))) {
      closeList();
    }
  };

  const toggle = () => {
    if (open) {
      closeList();
    } else {
      setListShown(true);
      setOpen(true);
    }
  };

  const pick = (id: SectionId) => {
    closeList();
    // The native anchor does the scrolling. Focus follows on the next frame,
    // once the list is inert, and never scrolls again.
    requestAnimationFrame(() => {
      document.getElementById(headingId(id))?.focus({ preventScroll: true });
    });
  };

  const active = items[current];

  return (
    <div
      ref={rootRef}
      data-nowbar
      className={styles.root}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onBlur={onBlur}
    >
      <div
        ref={barRef}
        className={styles.bar}
        data-shown={shown || undefined}
        data-visible={visible || undefined}
        data-open={open || undefined}
        inert={!shown}
      >
        <button
          ref={buttonRef}
          type="button"
          className={styles.button}
          aria-expanded={open}
          aria-controls={listId}
          onClick={toggle}
        >
          <span className="srOnly">{active.name}</span>
          <span aria-hidden="true" className={styles.prefix}>
            {prefix}
          </span>
          <span
            key={current}
            aria-hidden="true"
            className={styles.name}
            data-swap={swap || undefined}
          >
            {active.title}
          </span>
          <span aria-hidden="true" className={styles.count}>
            {active.count}
          </span>
          <span
            ref={progressRef}
            aria-hidden="true"
            className={styles.progress}
          >
            <span className={styles.track}>
              <span ref={fillRef} className={styles.fill} />
            </span>
            <span ref={knobRef} className={styles.knob} />
          </span>
          <svg
            aria-hidden="true"
            focusable="false"
            className={styles.chevron}
            viewBox="0 0 16 16"
            width="16"
            height="16"
          >
            <path
              d="M3 10l5-5 5 5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
      <ol
        ref={listRef}
        id={listId}
        aria-label={listLabel}
        className={styles.list}
        data-shown={listShown || undefined}
        data-open={open || undefined}
        inert={!listShown || !open}
      >
        {items.map(({ id, title, number }, i) => (
          <li key={id}>
            <a
              href={`#${id}`}
              className={styles.row}
              aria-current={i === current ? 'location' : undefined}
              ref={(node) => {
                rowRefs.current[i] = node;
              }}
              onClick={() => pick(id)}
            >
              <span className={styles.rowNumber}>{number}</span>
              <span className={styles.rowName}>{title}</span>
              <span aria-hidden="true" className={styles.dot} />
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
}

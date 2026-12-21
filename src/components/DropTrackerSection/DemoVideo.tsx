'use client';

import { useEffect, useRef, useState } from 'react';
import type { DemoSource } from '@/lib/demo-media';
import styles from './DemoVideo.module.css';

// The demo is a plain native player: it never starts on its own, never loops
// and has no controls of its own. This island does three small things around
// it. It sets the poster once the slot is close to the viewport, so the image
// is not fetched for a visitor who never scrolls here. It hides the
// placeholder label on the first play. And it shows a line of text when the
// clip cannot load, so the description below stays the way to read what the
// demo shows. That line lives in a live region that is always in the page, only
// empty until the failure: a region that appears together with its text is
// often not announced.
//
// The labels arrive as props because the client message provider carries only
// the language switch's messages. The server HTML and the first client render
// are the same: no poster, label showing, failure line empty.
export function DemoVideo({
  sources,
  posterSrc,
  title,
  label,
  errorText,
  placeholder,
}: {
  sources: readonly DemoSource[];
  posterSrc: string;
  title: string;
  label: string;
  errorText: string;
  placeholder: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [poster, setPoster] = useState<string | undefined>(undefined);
  const [played, setPlayed] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = video.current;
    if (!element) return;

    // A visitor can start the clip, or it can fail, before this island
    // hydrates, and those events are gone by the time the listeners below are
    // attached. So read where the element already is once, before listening.
    if (!element.paused) setPlayed(true);
    if (
      Boolean(element.error) ||
      element.networkState === HTMLMediaElement.NETWORK_NO_SOURCE
    ) {
      setFailed(true);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setPoster(posterSrc);
          observer.disconnect();
        }
      },
      { rootMargin: '400px 0px' },
    );
    observer.observe(element);

    // An error on the <source> does not bubble, but it does pass through its
    // parent on the way down, so a capturing listener sees both.
    const onError = () => setFailed(true);
    const onPlay = () => setPlayed(true);
    element.addEventListener('error', onError, true);
    element.addEventListener('play', onPlay);

    return () => {
      observer.disconnect();
      element.removeEventListener('error', onError, true);
      element.removeEventListener('play', onPlay);
    };
  }, [posterSrc]);

  return (
    <div className={styles.player}>
      <video
        ref={video}
        className={styles.video}
        controls
        preload="none"
        playsInline
        title={title}
        poster={poster}
        data-placeholder={placeholder ? '' : undefined}
      >
        {sources.map((source) => (
          <source key={source.src} src={source.src} type={source.type} />
        ))}
      </video>
      {placeholder ? (
        <span
          className={styles.videoLabel}
          aria-hidden="true"
          hidden={played || failed}
        >
          {label}
        </span>
      ) : null}
      <p className={styles.videoError} role="status">
        {failed ? errorText : ''}
      </p>
    </div>
  );
}

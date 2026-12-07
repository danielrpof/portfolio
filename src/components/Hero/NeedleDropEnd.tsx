'use client';

import { useEffect, useRef } from 'react';
import {
  NEEDLE_DROP_ATTR,
  NEEDLE_DROP_BACKSTOP_MS,
  NEEDLE_DROP_FLAG,
} from '@/lib/motion-gate';

// Ends the hero's needle drop: records in this tab that it played, then removes
// the attribute that keys every needle-drop animation. The attribute lives on
// <html>, which survives in-app navigation, so once it is gone a re-created
// hero renders at rest even when storage refuses the write. Safe to call more
// than once.
//
// Only this component writes the flag, and it only lives in the hero, so
// landing first on another page never uses up the homepage's drop.
function finishNeedleDrop() {
  try {
    sessionStorage.setItem(NEEDLE_DROP_FLAG, '1');
  } catch {
    // Blocked storage: removing the attribute below still stops in-app replays.
  }
  document.documentElement.removeAttribute(NEEDLE_DROP_ATTR);
}

// The drop ends when the notification dot's last pulse finishes (the dot
// carries data-needle-last), when the backstop fires (counted from when the
// tab is first visible), or when the hero
// unmounts. Keyframe names are hashed by CSS Modules, so the event is matched
// by the element, never by animation name.
export function NeedleDropEnd() {
  const alive = useRef(false);

  useEffect(() => {
    alive.current = true;
    if (!document.documentElement.hasAttribute(NEEDLE_DROP_ATTR)) {
      return () => {
        alive.current = false;
      };
    }

    const onEnd = (event: Event) => {
      if (
        event.target instanceof Element &&
        event.target.hasAttribute('data-needle-last')
      ) {
        finishNeedleDrop();
      }
    };
    // A tab opened in the background paints no frames, so the animations have
    // not started yet. The backstop is armed only once the tab is shown;
    // otherwise it would spend the drop before anyone could see it.
    let timer: number | undefined;
    const armBackstop = () => {
      if (document.hidden || timer !== undefined) return;
      timer = window.setTimeout(finishNeedleDrop, NEEDLE_DROP_BACKSTOP_MS);
    };
    document.addEventListener('animationend', onEnd);
    document.addEventListener('visibilitychange', armBackstop);
    armBackstop();

    return () => {
      alive.current = false;
      document.removeEventListener('animationend', onEnd);
      document.removeEventListener('visibilitychange', armBackstop);
      window.clearTimeout(timer);
      // A real unmount (a navigation during the drop) ends it, so a hero
      // created later cannot restart it. The end is deferred by a microtask
      // because React's development double run cleans up and re-runs this
      // effect straight away; the re-run sets `alive` again and cancels it.
      queueMicrotask(() => {
        if (!alive.current) finishNeedleDrop();
      });
    };
  }, []);

  return null;
}

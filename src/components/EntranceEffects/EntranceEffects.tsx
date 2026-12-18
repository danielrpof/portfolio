'use client';

import { useEffect } from 'react';
import { chapterHeadingId, chapterIds } from '@/lib/case-study-ids';
import { headingId, sections } from '@/lib/sections';
import { MOTION_ATTR, MOTION_READY_ATTR } from '@/lib/motion-gate';

// Every anchor target this component knows: the id in a link's hash, mapped to
// the id of the heading that takes focus. Homepage sections and case study
// chapters share one map, so their ids must not collide.
const headingIds = new Map<string, string>([
  ...sections.map(({ id }) => [id, headingId(id)] as const),
  ...chapterIds.map((id) => [id, chapterHeadingId(id)] as const),
]);

const decodeHash = (hash: string) => {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return '';
  }
};

// The share of the pipeline canvas that must be visible to start its run.
const CANVAS_THRESHOLD = 0.35;

// How much of the viewport the canvas may fill instead: on a viewport shorter
// than the canvas can reach 35% of itself (high zoom), most of the viewport
// is the same as "seen".
const CANVAS_VIEWPORT_SHARE = 0.8;

// A callback must fire as the visible share grows, so the observer reports
// every 1/40 of the canvas; 0.35 is one of the steps.
const CANVAS_STEPS = Array.from({ length: 41 }, (_, step) => step / 40);

// The visible share of the canvas that starts its run: 35%, or, when the
// canvas is so tall that the viewport can never show 35% of it, most of the
// viewport.
const runRatio = ({
  boundingClientRect,
  rootBounds,
}: IntersectionObserverEntry) => {
  const viewport = rootBounds?.height;
  const canvas = boundingClientRect.height;
  if (!viewport || !canvas) return CANVAS_THRESHOLD;
  return Math.min(
    CANVAS_THRESHOLD,
    (viewport / canvas) * CANVAS_VIEWPORT_SHARE,
  );
};

const trimSlash = (pathname: string) => pathname.replace(/\/$/, '');

// Native fragment navigation scrolls to the section but leaves focus where it
// was. A same-page link to a homepage section or a case study chapter moves
// focus to its heading without scrolling again. The hash is only looked up in
// the map above and the element is fetched by id; it is never used as a
// selector.
function focusRegistryHeading(event: MouseEvent) {
  // Only a plain primary click that navigates in this tab moves focus. A
  // prevented click, a modified click and a click on a link with another
  // target do not navigate here.
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  if (!(event.target instanceof Element)) return;
  const anchor = event.target.closest('a');
  if (!anchor) return;
  if (anchor.target && anchor.target !== '_self') return;

  let url: URL;
  try {
    url = new URL(anchor.href, window.location.href);
  } catch {
    return;
  }
  if (trimSlash(url.pathname) !== trimSlash(window.location.pathname)) return;

  const target = headingIds.get(decodeHash(url.hash));
  if (!target) return;

  requestAnimationFrame(() => {
    document.getElementById(target)?.focus({ preventScroll: true });
  });
}

// Plays each section's entrance once per page load: the first time a heading
// mask enters the viewport its section is marked seen and no longer observed.
// This component lives in the layout, which does not remount on a soft
// navigation, so a MutationObserver picks up masks that later pages add.
// It also plays the pipeline's run-through once per page load: a second
// observer, created only on a page that has a pipeline canvas, marks the
// canvas's figure run when 35% of the canvas is visible (or, on a viewport too
// short to show that much of it, most of the viewport). A canvas already
// scrolled past is marked run too, so it is never seen dimmed.
export function EntranceEffects() {
  useEffect(() => {
    document.addEventListener('click', focusRegistryHeading);

    const root = document.documentElement;
    let observer: IntersectionObserver | undefined;
    let canvasObserver: IntersectionObserver | undefined;
    let mutations: MutationObserver | undefined;

    // Without a working observer everything renders in its final state.
    const giveUp = () => {
      observer?.disconnect();
      canvasObserver?.disconnect();
      mutations?.disconnect();
      observer = undefined;
      canvasObserver = undefined;
      mutations = undefined;
      root.removeAttribute(MOTION_ATTR);
    };

    if (root.hasAttribute(MOTION_ATTR)) {
      try {
        const pending = new Set<Element>();
        // Every mask this effect has taken on, so a mask is observed once and
        // a seen one is never observed again.
        const known = new WeakSet<Element>();
        const markSeen = (mask: Element, self: IntersectionObserver) => {
          mask.closest('[data-entrance]')?.setAttribute('data-seen', '');
          pending.delete(mask);
          self.unobserve(mask);
        };

        // The pipeline canvases waiting for their run, and every canvas this
        // effect has taken on. The flag is only ever set, never removed.
        const pendingCanvases = new Set<Element>();
        const knownCanvases = new WeakSet<Element>();
        const markRun = (canvas: Element) => {
          canvas.closest('figure')?.setAttribute('data-run', '');
          pendingCanvases.delete(canvas);
          canvasObserver?.unobserve(canvas);
        };
        // A canvas that went from below the viewport to above it in one jump
        // is never reported, so any callback sweeps the pending ones; zero
        // height means not laid out.
        const sweepCanvases = () => {
          for (const canvas of [...pendingCanvases]) {
            const { bottom, height } = canvas.getBoundingClientRect();
            if (height > 0 && bottom <= 0) markRun(canvas);
          }
        };
        const onCanvases = (entries: IntersectionObserverEntry[]) => {
          for (const entry of entries) {
            const jumpedOver =
              !entry.isIntersecting &&
              entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 0);
            if (
              (entry.isIntersecting &&
                entry.intersectionRatio >= runRatio(entry)) ||
              jumpedOver
            ) {
              markRun(entry.target);
            }
          }
          sweepCanvases();
        };

        observer = new IntersectionObserver(
          (entries, self) => {
            for (const entry of entries) {
              // A mask fully above the viewport (a deep link, a fast jump) is
              // seen too, so scrolling back up never reveals invisible content.
              const jumpedOver =
                !entry.isIntersecting &&
                entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 0);
              if (entry.isIntersecting || jumpedOver)
                markSeen(entry.target, self);
            }
            // An observer only reports changes, so a mask that went from below
            // the viewport to above it in one jump is never reported. Sweep the
            // rest on every callback; zero height means not laid out.
            for (const mask of [...pending]) {
              const { bottom, height } = mask.getBoundingClientRect();
              if (height > 0 && bottom <= 0) markSeen(mask, self);
            }
            sweepCanvases();
          },
          { rootMargin: '0px 0px -10% 0px', threshold: 0 },
        );

        const scan = () => {
          // Masks and canvases of a page that has since unmounted are dropped.
          for (const mask of [...pending]) {
            if (mask.isConnected) continue;
            pending.delete(mask);
            observer?.unobserve(mask);
          }
          for (const canvas of [...pendingCanvases]) {
            if (canvas.isConnected) continue;
            pendingCanvases.delete(canvas);
            canvasObserver?.unobserve(canvas);
          }
          document.querySelectorAll('[data-entrance-mask]').forEach((mask) => {
            if (known.has(mask)) return;
            known.add(mask);
            pending.add(mask);
            observer?.observe(mask);
          });
          document.querySelectorAll('[data-pipe-canvas]').forEach((canvas) => {
            if (knownCanvases.has(canvas)) return;
            knownCanvases.add(canvas);
            canvasObserver ??= new IntersectionObserver(onCanvases, {
              threshold: CANVAS_STEPS,
            });
            pendingCanvases.add(canvas);
            canvasObserver.observe(canvas);
          });
        };
        scan();
        mutations = new MutationObserver(() => {
          try {
            scan();
          } catch {
            giveUp();
          }
        });
        mutations.observe(document.body, { childList: true, subtree: true });
        root.setAttribute(MOTION_READY_ATTR, '');
      } catch {
        giveUp();
      }
    }

    return () => {
      observer?.disconnect();
      canvasObserver?.disconnect();
      mutations?.disconnect();
      document.removeEventListener('click', focusRegistryHeading);
    };
  }, []);

  return null;
}

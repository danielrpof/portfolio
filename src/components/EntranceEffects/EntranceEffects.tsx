'use client';

import { useEffect } from 'react';
import { headingId, sections } from '@/lib/sections';
import { MOTION_ATTR, MOTION_READY_ATTR } from '@/lib/motion-gate';

const registryIds = new Set<string>(sections.map(({ id }) => id));

const decodeHash = (hash: string) => {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return '';
  }
};

const trimSlash = (pathname: string) => pathname.replace(/\/$/, '');

// Native fragment navigation scrolls to the section but leaves focus where it
// was. A same-page link to a registry id moves focus to that section's heading
// without scrolling again. The hash is only compared with registry ids and the
// element is fetched by id; it is never used as a selector.
function focusRegistryHeading(event: MouseEvent) {
  if (!(event.target instanceof Element)) return;
  const anchor = event.target.closest('a');
  if (!anchor) return;

  let url: URL;
  try {
    url = new URL(anchor.href, window.location.href);
  } catch {
    return;
  }
  if (trimSlash(url.pathname) !== trimSlash(window.location.pathname)) return;

  const id = decodeHash(url.hash);
  if (!registryIds.has(id)) return;

  requestAnimationFrame(() => {
    document
      .getElementById(headingId(id as (typeof sections)[number]['id']))
      ?.focus({ preventScroll: true });
  });
}

// Plays each section's entrance once per page load: the first time a heading
// mask enters the viewport its section is marked seen and no longer observed.
export function EntranceEffects() {
  useEffect(() => {
    document.addEventListener('click', focusRegistryHeading);

    const root = document.documentElement;
    let observer: IntersectionObserver | undefined;

    if (root.hasAttribute(MOTION_ATTR)) {
      try {
        const pending = new Set<Element>();
        const markSeen = (mask: Element, self: IntersectionObserver) => {
          mask.closest('[data-entrance]')?.setAttribute('data-seen', '');
          pending.delete(mask);
          self.unobserve(mask);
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
          },
          { rootMargin: '0px 0px -10% 0px', threshold: 0 },
        );
        document.querySelectorAll('[data-entrance-mask]').forEach((mask) => {
          pending.add(mask);
          observer?.observe(mask);
        });
        root.setAttribute(MOTION_READY_ATTR, '');
      } catch {
        // Without a working observer everything renders in its final state.
        observer?.disconnect();
        observer = undefined;
        root.removeAttribute(MOTION_ATTR);
      }
    }

    return () => {
      observer?.disconnect();
      document.removeEventListener('click', focusRegistryHeading);
    };
  }, []);

  return null;
}

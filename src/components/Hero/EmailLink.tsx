'use client';

import { useSyncExternalStore } from 'react';

// A part may not hold whitespace, a second at sign, or the characters that end
// the address part of a mailto URL (? & # : /), so a misconfigured value is
// ignored. It is not a full address check: the parts are owner-set build values.
const SAFE_PART = /^[^\s@?&#:/]+$/;

// The href never changes after hydration, so the store has nothing to watch.
const subscribe = () => () => {};

// The address arrives as two build-time parts and is only joined here, in the
// browser. The at sign comes from a decode call on purpose: the minifier folds
// a plain string join of two inlined constants into one literal, which would
// put the whole address in a built file. Each part is read through its literal
// name at call time, which is what lets the build inline it.
function emailHref(): string | null {
  const user = process.env.NEXT_PUBLIC_EMAIL_USER;
  const domain = process.env.NEXT_PUBLIC_EMAIL_DOMAIN;
  if (!user || !domain || !SAFE_PART.test(user) || !SAFE_PART.test(domain)) {
    return null;
  }
  return 'mailto:' + user + decodeURIComponent('%40') + domain;
}

// The server HTML and the first client render both use the fallback, so the
// page without JavaScript links to the contact section and hydration matches.
// The label is the same in every state, so nothing shifts when the href does.
export function EmailLink({
  label,
  fallbackHref,
  className,
}: {
  label: string;
  fallbackHref: string;
  className?: string;
}) {
  const href = useSyncExternalStore(
    subscribe,
    () => emailHref() ?? fallbackHref,
    () => fallbackHref,
  );

  return (
    <a className={className} href={href}>
      {label}
    </a>
  );
}

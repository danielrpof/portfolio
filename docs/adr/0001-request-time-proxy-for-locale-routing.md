---
status: accepted
---

# A request-time proxy for locale routing is the only exception to static-only pages

Every page is statically generated, and the contact endpoint was meant to be the only server code. The bare root URL still has to send each visitor to `/en` or `/es`: a saved locale preference wins, then the browser's `Accept-Language`, with English as the fallback. We use the i18n library's request-time proxy for this, and limit its matcher to `/` and paths with no locale prefix. Locale-prefixed pages never pass through it and stay plain static files on the CDN. The proxy only redirects and renders nothing.

## Considered Options

- **Static root page with an inline script redirect.** Rejected: it shows a blank page before redirecting and needs a separate fallback for crawlers and visitors without JavaScript.
- **Host-level redirect rules matching headers and cookies.** Rejected: pattern rules can't honor `Accept-Language` quality weights (`q=`), so they would pick the wrong locale for multi-language browsers.
- **The proxy on every route (the library default).** Rejected: it adds a function call to every page view, and it rewrites the remembered locale whenever someone opens a shared link in the other locale.

## Consequences

- Only the locale switch writes the locale preference. The proxy reads it and never writes it, so opening `/es/...` from a shared link doesn't change where `/` sends that visitor later.
- The proxy runs as a server function on each request to `/` or an unprefixed path. That is small but not zero, so keep the matcher narrow when routes are added.
- Every route and section ID is the same in both locales, so the proxy and the switch only ever swap the locale prefix.

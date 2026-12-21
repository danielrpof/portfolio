---
status: accepted
---

# The 404 page is one page that shows both languages

A mistyped address gets a styled 404 page with a real 404 status, a server-rendered body and a `noindex` tag. It is a single page that shows English and Spanish together, under a header with only the wordmark. It uses Next's experimental `global-not-found` file (`experimental.globalNotFound` in `next.config.ts`, `src/app/global-not-found.tsx`). The page reads both message files directly and links to both home pages and both case studies.

The only root layout sits in the dynamic `[locale]` segment, because the `<html lang>` tag follows the URL. A page that matches no route never reaches that layout, so a catch-all route inside it cannot render the full frame. We built that catch-all and measured it on a production build. With dynamic params off, `/en/xyz` was Next's default unstyled 404. With them on, the status was 404 but the body was an empty shell that fills in only after scripts run, and `/foo.html` was the empty shell either way. A page that is blank without scripts is not an acceptable 404. The `global-not-found` file returned a 404 with the full body, already rendered, for `/en/xyz`, `/es/xyz`, `/en/a/b`, `/foo.html` and `/en/projects/nope`. An unprefixed word such as `/proyectos` is first redirected by the proxy to a language and then gets the same page.

## Considered Options

- **A catch-all route and a `not-found` file inside the locale layout (full frame, one language per URL).** Rejected: measured as described above. It would have given the top bar, the footer and the visitor's language, but not a real body.
- **Leave Next's default 404.** Rejected: it is unstyled, has no language and no way back into the site.
- **Detect the visitor's language on the 404 page.** Not possible: the `global-not-found` page has no request context and is prerendered. Showing both languages is the honest alternative.

## Consequences

- The 404 does not follow the language of the URL or the saved language choice. Both languages are shown, English first, and each has its own links.
- There is no top bar, no language switch, no footer and no skip link on the 404. The wordmark links to `/`, and the proxy sends the visitor to their language from there.
- `experimental.globalNotFound` is an experimental flag. Check it when upgrading Next. If a later release renders not-found content inside the locale layout, a small change can move the page to the full frame and one language.
- The page ships no script of its own and carries no analytics, so visits to wrong addresses are not counted.
- Next adds no font preload links to this page. With the usual swap, the text painted in the fallback face and moved when the real face loaded, which pushed the second language block down by about 0.07 on a phone. The sentence under each heading therefore keeps room for two lines on a phone, so the page is the same height in either face, at the cost of one empty line when the real face fits it on one. The page has no other source of layout shift.
- The page never reads or prints the requested path, so a crafted address cannot put text on it.

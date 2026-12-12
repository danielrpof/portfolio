---
status: accepted
---

# The contact form posts to a Server Action on the static homepage

The contact form is the site's only server code. It posts to a Server Action on the homepage itself, not to a separate Route Handler. The action lets the form work before or without JavaScript: the browser posts to `/{locale}#contact` and gets the page back with the result, and with JavaScript the result updates in place, from the same server result. The homepage stays statically generated for normal visits. Only a POST runs the action.

A spike on Next.js 16.5.0 confirmed it before any building began: `next build` still lists `/en` and `/es` as statically generated with the action on the page, under the layout's `dynamic = 'error'`. A POST with JavaScript off returns the rendered result and lands at `#contact`.

## Considered Options

- **A Route Handler at `/api/contact`, called with `fetch`.** Rejected: the form would need JavaScript to send, or a redirect plus a result flag in the URL to work without it. That splits the result into two code paths.

## Consequences

- The action can't read the locale from the route: the locale functions throw inside a Server Action. The form sends the locale in a hidden field, and the action returns error codes that the page turns into text in its own locale.
- React empties uncontrolled fields after a form action, even on failure. The action sends back every submitted value, and the fields use it as their default.
- The locale proxy never sees the POST, because its matcher excludes locale-prefixed paths (ADR 0001). The form's target must keep the locale prefix.
- Action IDs change with each build. A page left open across a deploy can fail to find its action, so the client treats a rejected call as a normal send failure.

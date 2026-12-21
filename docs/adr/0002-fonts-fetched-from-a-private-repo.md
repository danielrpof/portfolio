---
status: accepted
---

# Font files are fetched from a private repo at build time, never committed here

The site self-hosts Chillax and Satoshi through `next/font/local`. Their license (ITF Free Font License v2.0, bundled with each Fontshare download) allows self-hosting the fonts on our own website. Section 02 forbids making the font files available through a public repository or publicly accessible server, so they can't live in this public repo. They live in a private repo that holds only the official font files and the license. Before each build, a small script fetches them using a read-only token scoped to that one repo. The token is stored as a CI secret, a Dependabot secret and a hosting environment variable.

## Considered Options

- **Commit the fonts here.** Rejected: it breaks the license's ban on redistribution.
- **Hand-written `@font-face` that falls back to system fonts when the files are missing.** Rejected: builds without the token would still pass, but we would have to compute and maintain the fallback metrics and preload tags ourselves, which `next/font/local` does for us.
- **The font vendor's hosted CSS.** Rejected: it adds a request to a third-party server in front of the hero's largest paint, and it gives up the control that self-hosting gives.

## Consequences

- A build without the token fails on purpose, including a fresh clone of this repo. Only the owner and Dependabot build it.
- The token expires and must be renewed before it does, or every build, including production deploys, starts failing.
- The license forbids subsetting or converting the font files (sections 02 and 05). Ship the official woff2 files unchanged, and don't let any tool subset them.
- Amended 2026-12-20, for the link preview image: the private repo also holds the unmodified static Chillax Semibold TrueType file from the same download, pinned by its sha256 in the fetch script like the woff2 files. The preview image route reads it while the site is built, because `next/og` accepts TTF, OTF and WOFF but not woff2, and converting the woff2 is forbidden. The file is read on the server only: it is never under `public/`, never committed, never imported by client code and never emitted into the client files. The woff2 files stay the fonts the site itself serves, and no font file is ever public.
- The fetched files go to a git-ignored path, so they can't be committed by accident.

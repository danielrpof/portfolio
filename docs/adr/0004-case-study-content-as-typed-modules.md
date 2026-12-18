---
status: accepted
---

# Case study content is typed TSX modules, not MDX

The drop-tracker case study is long-form Content, written once per locale. It is kept as one typed TSX module per locale in `src/content/{en,es}/`, each satisfying one shared content type keyed by the case study's chapters. Prose is JSX. Proof links, excerpts, the pipeline diagram and the demo are ordinary components and typed values.

The site's guarantees rest on the type checker: a missing message key, an unknown proof target or a wrong prop fails `tsc` and CI. `tsc` does not check `.mdx` files, so in MDX a mistyped proof target or a missing chapter would pass type checking and surface only at build or in the browser. Typed modules keep those mistakes in the type check, and the shared content type gives locale parity for free.

## Considered Options

- **MDX compiled at build time (`@next/mdx`).** Rejected. Writing prose is nicer, but there are only two files, drafted and then reviewed on the rendered page. Checking parity would need a custom parser over the MDX syntax tree. It adds a dependency and an `mdx-components.tsx`, and under Turbopack its remark and rehype plugins accept only serialisable options.
- **MDX with parity checked on the rendered page.** Rejected. It tests the outcome, but proof targets and props would still go unchecked until the end-to-end run.

## Consequences

- Editing the prose means editing JSX. Long paragraphs need care with entities and whitespace, and the owner reviews copy on the rendered page or a preview deployment, not in the source.
- The one type check that the content type can't express (chapter order, and the same proof targets per chapter in both locales) is a small unit test.
- Excerpts are typed entries that point at a proof target. The proof-link checker confirms each one appears verbatim in its file at the pin, so excerpts can't drift from the code they quote.
- Moving to MDX later means converting both locale modules and adding the parity checks that the types give today.

// Shared CSS parser for every stylesheet test. The CSS lint depends on
// PostCSS but its default export is only the plugin marker, and the strict
// package layout leaves no top-level `postcss` to import. So PostCSS is
// loaded from the lint package's own install location, where its declared
// dependency always resolves. That way the tests parse CSS with the same
// parser the lint uses and no extra package is needed. If the lint ever stops
// depending on PostCSS, this import fails loudly and every CSS test goes red.
import { createRequire } from 'node:module';
import type stylelint from 'stylelint';

type Postcss = stylelint.PostcssResult['stylelint']['postcss'];

const requireFromTests = createRequire(import.meta.url);
const requireFromLint = createRequire(requireFromTests.resolve('stylelint'));
const postcss = requireFromLint('postcss') as Postcss;

export type CssRoot = ReturnType<Postcss['parse']>;

export function parseCss(css: string, from?: string): CssRoot {
  return postcss.parse(css, { from });
}

# Portfolio

The words used across the portfolio site's code, docs and decisions. The site is a bilingual (EN/ES) showcase whose claims are backed by links to real code.

## Language

**Locale**:
One of the two languages the site is published in, `en` or `es`. Every page exists once per locale.
_Avoid_: Language (in code), lang, region

**Locale preference**:
The locale a visitor chose explicitly with the locale switch, remembered for later visits. It is never inferred from browsing a page in the other locale.
_Avoid_: Saved language, default locale, detected locale

**Detected locale**:
The locale picked for a visitor who has no locale preference, from their browser's language settings, with English as the fallback.
_Avoid_: Default locale, auto locale

**Locale switch**:
The EN | ES control that moves a visitor to the same page and section in the other locale and records their locale preference.
_Avoid_: Language toggle, language picker

## Content

**UI string**:
A short piece of interface text (labels, headings, footer lines) kept in the per-locale message file.
_Avoid_: Copy, translation, text

**Content**:
Long-form writing, such as the case study and About prose, kept per locale in its own content files rather than in the message file.
_Avoid_: Copy, UI string, page text

**Section**:
One numbered part of the homepage, listed in the tracklist. Its identity is the same in both locales, so switching locale keeps the visitor on it.
_Avoid_: Track, block, panel

**Placeholder**:
Stand-in text or media that marks where real content or owner assets will go before launch.
_Avoid_: Mock, dummy, lorem

## Proof

**Proof link**:
A link from a claim on the site to the code, commit or record that backs it, pinned to a commit or tag so it never drifts.
_Avoid_: Source link, reference, repo link

**Pipeline claim**:
The footer statement that names the deployed commit and, on production only, asserts that it passed every required check.
_Avoid_: Build badge, status line, commit footer

**Deployment kind**:
Where a build is running: **production** (from `main`, carries the full pipeline claim), **preview** (one per pull request, never claims a pass) or **local** (no deployment).
_Avoid_: Environment, stage, target

**Launch**:
The moment the finished site becomes visible to search engines. Before launch, production is reachable but asks not to be indexed.
_Avoid_: Go-live, release, publish

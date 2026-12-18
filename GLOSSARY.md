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
A short piece of interface text (labels, headings, footer lines, and short section prose such as About) kept in the per-locale message file.
_Avoid_: Copy, translation, text

**Content**:
Long-form writing at the length of the case study, kept per locale in its own content files rather than in the message file.
_Avoid_: Copy, UI string, page text

**Draft content**:
Content that is written but not yet signed off by the owner in its locale. It is the real text awaiting approval, so it is not a placeholder. Launch is blocked while any remains.
_Avoid_: Placeholder, unapproved copy, WIP

**Section**:
One numbered part of the homepage, listed in the tracklist. Its identity is the same in both locales, so switching locale keeps the visitor on it.
_Avoid_: Track, block, panel

**Chapter**:
One numbered part of the case study, listed in the case study's tracklist. Its identity is the same in both locales. It is not a section: the now viewing bar never names a chapter.
_Avoid_: Section, case study section, part

**Hero**:
The unnumbered opening of the homepage, before the first section. It is not a section and has no place in the tracklist.
_Avoid_: Intro section, header, banner

**Entrance**:
A section's short reveal the first time it comes into view on a page load. It never replays, and visitors who ask for reduced motion see the section already in place. The hero has no entrance; it has the needle drop.
_Avoid_: Animation, transition, reveal

## Hero

**Cover**:
The square album-sleeve artwork in the hero, with the owner's name set as cover art. The name on the cover is the page's main heading.
_Avoid_: Sleeve, card, logo

**Record**:
The vinyl disc, with its label and sheen, that sits behind the cover and peeks out from it.
_Avoid_: Disc, vinyl, spinner

**Pitch**:
The headline and the lede beside the cover: the plain-language statement of who the owner is and what they build.
_Avoid_: Intro, tagline, hero text

**Lede**:
The short paragraph under the headline that expands the pitch.
_Avoid_: Intro, subtitle, description

**Notification**:
The on-page rendering of a real drop-tracker alert, showing what the product sends when it detects a release. It always mirrors an alert the product really sent. When no real alert is available yet, its place is held by a placeholder that obviously reads as one, never by an invented alert.
_Avoid_: Embed, ping, toast, alert card

**Needle drop**:
The hero's one-time opening animation: the cover appears, the record slides out and settles, the name sets in, then the pitch's links and the notification follow. It plays once per browsing session, never delays interaction, and visitors who ask for reduced motion see the hero already in place.
_Avoid_: Intro, intro animation, entrance, splash

## Site frame

**Top bar**:
The strip at the top of every page with the name, links to the sections, the locale switch and the CV link. It scrolls away with the page.
_Avoid_: Header, navbar, menu

**Tracklist**:
The numbered list of a page's sections or chapters in reading order, styled like the back of an album sleeve. On the homepage it sits at the bottom of the hero and lists the sections; on the case study it sits under the page header and lists the chapters.
_Avoid_: Table of contents, section nav, menu

**Now viewing bar**:
The bar that floats at the bottom of the homepage once the visitor scrolls past the hero. It names the current section, shows how far down the page they are, and opens the section list.
_Avoid_: Progress bar, player bar, sticky nav

**Section list**:
The numbered list of sections that the now viewing bar opens, with the current section marked. Picking one takes the visitor there.
_Avoid_: Menu, dropdown, drawer

**CV link**:
The link that opens the CV for the current locale as a PDF in a new tab.
_Avoid_: CV download, resume button

**Placeholder**:
Stand-in text or media that marks where real content or owner assets will go. No placeholder remains at launch.
_Avoid_: Mock, dummy, lorem

## Contact

**Contact form**:
The three-field form (name, email, message) in the contact section that sends the visitor's message to the owner by email. It works with or without JavaScript.
_Avoid_: Contact widget, message box, endpoint

**Direct links**:
The email, LinkedIn and GitHub links beside the contact form, for visitors who would rather not use the form or whose message didn't go through.
_Avoid_: Social links, contact links, socials

**Honeypot**:
A field of the contact form that people never see or reach, so only a bot fills it. A submission with it filled is silently discarded: the sender sees the normal success state and no email is sent.
_Avoid_: Trap field, spam field, CAPTCHA

**Test sender**:
The stand-in for real email delivery. It reports a send as done without sending anything, and it can be told to fail so the failure state can be tested. It runs only where it is switched on explicitly (`CONTACT_SENDER=test`: CI, local development and preview deployments), and never on production.
_Avoid_: Mock sender, fake sender, placeholder

**Verified sender**:
The sender address that a real message from the production site was confirmed to arrive from, recorded in the site config. Launch is blocked while it differs from the address the code sends from, so a new sender needs a new confirmed delivery. It is not a Placeholder, because nothing on the page stands in for it.
_Avoid_: Verified flag, sender check, delivery flag

## Proof

**Proof link**:
A link from a claim on the site to the code, commit or record that backs it. It never drifts: it is pinned to a commit, or points to a record that can't change, such as a pull request.
_Avoid_: Source link, reference, repo link

**Repo link**:
A link to a project repository's home page, so a visitor sees its current README. It backs no specific claim, so it is not a proof link and is not pinned.
_Avoid_: Proof link, project link

**Pipeline claim**:
The footer statement that names the deployed commit and, on production only, asserts that it passed every required check.
_Avoid_: Build badge, status line, commit footer

**Deployment kind**:
What Vercel reports for a build: **production** (carries the full pipeline claim), **preview** (never claims a pass) or **local** (no deployment reported). The kind decides the pipeline claim in the footer and has nothing to do with email.
_Avoid_: Environment, stage, target

**Launch**:
The moment the finished site becomes visible to search engines. Before launch, production is reachable but asks not to be indexed.
_Avoid_: Go-live, release, publish

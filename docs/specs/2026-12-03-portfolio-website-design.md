# Portfolio Website — Design

**Date:** 2026-12-03
**Owner:** Daniel (danielrpof)
**Status:** Approved. Scope and visual direction decided (see 5.10). The case study page layout is mocked when its phase starts.

## 1. Intent

A personal portfolio for Daniel, an 8th-semester software engineering student and full stack developer who wants to move into cloud, infra and DevOps roles later.

**Who it's for:**
- **Primary:** recruiters screening for **junior full stack** roles. They spend 30–60 seconds on the page and need to come away believing Daniel can build a complete product end to end (UI, API, database, deployment, pipeline).
- **Secondary:** engineers who click through after a referral or screening and want depth.

**Why full stack, not DevOps, in the headline:** Daniel is applying mostly to full stack roles. Junior DevOps/cloud roles are rare, and Daniel has no professional dev team experience yet. Cloud/DevOps work appears as a strength that sets Daniel apart, not as the job title.

**The site is proof of frontend work in itself.** It has to be built with mainstream, in-demand frontend technology and show real CSS and animation craft.

## 2. Goals, non-goals, anti-goals

**Goals**
- A recruiter understands "full stack developer who ships whole products" in under a minute, with no clicks.
- Drop-tracker is shown as a real product (demo video, screenshots, a Discord notification) and backed by a case study engineers can dig into.
- The site addresses "no team experience" by showing drop-tracker's team-grade workflow (PRs, CI gates, reviews, ADRs).
- Fully bilingual: English and Spanish.
- Fast on both mobile and desktop, while supporting rich, custom animations.
- Costs nothing to run beyond an optional domain.

**Non-goals (for now)**
- A blog. Write-ups can come after launch.
- A live, clickable drop-tracker instance. There is no always-on deployment.
- An interactive mock of the drop-tracker UI.
- A CMS. Content lives in the repo.

**Anti-goals (a failure even if it works)**
- **Looks generic or "too professional/basic."** Daniel explicitly wants a distinctive look. A template-looking site fails the frontend-proof goal.
- **Slow on mobile.** Heavy animations that stutter on mid-range phones or tank the Lighthouse score.
- **Keyword soup.** A skills wall of logos with no proof behind them.
- **Infra jargon up top.** The headline area must stay readable to a non-technical recruiter.

## 3. Constraints

- **Hosting: Vercel, free tier.** No paid cloud. Drop-tracker's Azure student subscription expires in about two months and cannot be relied on.
- **Mainstream stack:** technologies commonly requested in job postings (React, TypeScript, HTML, CSS, JavaScript).
- **Two languages, EN and ES,** on every page, including the case study.
- **Performance:** lightweight on both PC and mobile.
- **Accessibility:** respect `prefers-reduced-motion`. Text meets WCAG AA contrast. The whole site works by keyboard.

## 4. Approaches considered

| Approach | Trade-off | Outcome |
|---|---|---|
| **Next.js + React + TypeScript on Vercel** | The most in-demand React framework, and Vercel is its native host (free, preview deploys per PR). React adds ~45KB gzipped of baseline JS. | **Chosen** |
| Astro + React islands on AWS (S3/CloudFront via Terraform) | Lightest output and best for content, plus a second-cloud infra story. But Astro isn't what postings ask for, and AWS costs money. | Rejected: cost and less job-market recognition |
| Angular | Requested at larger companies, but heavy for a mostly-content site with weaker Vercel support. | Rejected |
| React Router (same as drop-tracker's UI) | Familiar, but i18n routing and SEO would be hand-built, and it shows nothing new. | Rejected |
| Plain HTML/CSS/JS | Shows fundamentals but no framework. i18n is hand-built. | Rejected |

Daniel picked Next.js after the constraints of Vercel hosting, mainstream tech and rich animations were on the table.

## 5. Decisions made

### 5.1 Stack
- **Next.js (App Router) + React + TypeScript.**
- **Styling:** hand-written **CSS Modules** with modern CSS (custom properties, grid, container queries, transitions/keyframes). No UI component kit and no Tailwind. Custom CSS is the proof of CSS skill and is required for a distinctive look.
- **Animation:** CSS first. **Motion** (`motion`, formerly Framer Motion) for page transitions, staggered entrances and gestures. **GSAP** only if a design needs heavy scroll-driven sequences, loaded only on the pages that use it.
- **i18n:** `next-intl`.
- **Contact form:** a Next.js server endpoint (Route Handler or Server Action) that sends email through **Resend** (free tier).
- **Hosting:** Vercel.
- **Fonts: Chillax** for titles and headings, **Satoshi** for body text. Both are from Indian Type Foundry and distributed free via Fontshare. Neither is on Google Fonts, so self-host the woff2 files with `next/font/local`: preload only the weights used, use `font-display: swap`, and set a metric-matched fallback to avoid layout shift.

### 5.2 Rendering and performance
- All pages are **statically generated** at build time and served from Vercel's CDN. The only server code is the contact form endpoint.
- **React Server Components by default.** Client components only for interactive pieces (language toggle, animated sections, contact form).
- **Performance gates in CI:** a mobile Lighthouse performance score of at least ~95, and a JS bundle size budget. A PR that breaks either fails.
- Images go through `next/image`. The demo video is lazy-loaded (it loads only near the viewport, with a poster image).
- Animate only compositor-friendly properties (`transform`, `opacity`). Every animation has a reduced-motion fallback.

### 5.3 Bilingual behavior
- **Toggle:** an EN | ES switch in the top bar, visible on every page.
- **Routes:** each language has its own path, `/en/...` and `/es/...`, so links are shareable per language and both versions are indexed. Include `hreflang` alternates.
- **First visit:** detect the language from the browser's `Accept-Language`. After the visitor switches, remember the choice (cookie).
- **Strings** live in one message file per locale, separate from components. A missing key should be easy to catch (type-checked or a CI check).
- **CV:** the CV download serves the file matching the current language.
- **Case study:** written in both languages.

### 5.4 Content — main page (in order)
1. **Top bar:** name, links to each section, EN | ES toggle, CV download.
2. **Intro:** headline along the lines of *"Full stack developer. I build products end to end and ship them to the cloud."*, with links to CV, GitHub, LinkedIn and email.
3. **Featured project: drop-tracker**
   - The problem in one line: get notified when watched artists release music, including guest features and deluxe additions that music platforms don't surface.
   - A 30–60s screen recording: adding an artist → a Discord notification arriving.
   - UI screenshots (watchlist, history).
   - A real Discord embed (e.g. a guest feature or deluxe change).
   - A simple layer diagram: React UI → Go API → Postgres → Discord, with deployment underneath (Docker, GitHub Actions, Terraform, Azure).
   - Tech tags: React, TypeScript, Go, PostgreSQL, Docker, GitHub Actions, Terraform, Azure.
   - Links: repo, case study.
4. **How I work:** a short strip with a line like *"Built with a team-grade workflow: every change is a pull request, CI quality gates block the merge, and decisions are written down as design records."* Each point links to proof in the drop-tracker repo. Claim only what the linked proof shows.
5. **Other projects:** `go-automation-runner` (a containerized Go jobs API with API-key auth). `nugget` (a personal finance tracker with auto-update, private repo) only if Daniel approves, as screenshots without a code link.
6. **Skills:** grouped as Frontend / Backend / Data / Cloud & DevOps. Each item links to where it shows up in Daniel's code. Lead with what full stack postings ask for (React, TypeScript, Go, REST, PostgreSQL, Docker), then cloud tools.
7. **About:** 8th semester, what Daniel is looking for, based in **Medellín, Colombia**, open to remote.
8. **Contact:** the form, plus direct links.
9. **Footer:** "Deployed from commit `<short sha>` · pipeline ✓", built from Vercel's `VERCEL_GIT_COMMIT_SHA` at build time.

Class lab repos are left off, or covered by one line about data coursework.

### 5.5 Content — drop-tracker case study page
Sections: problem → demo (video) → architecture → CI pipeline → infrastructure (Terraform on Azure, GitHub OIDC, plus the managed-identity workaround when the university tenant blocked app registrations, and the apply → smoke test → destroy design) → key decisions (from its ADRs) → bugs found and fixed (e.g. the passphrase gate bypass and the DSN leak in logs) → what's next.

Source material lives in the drop-tracker repo: `docs/adr/`, `.github/workflows/full-pipeline.yml`, `infra/`, `cmd/migration-check/`, `docs/api/status-contract.md`, and its resolved debugging notes.

### 5.6 Demo assets
- Record the video and screenshots from drop-tracker running **locally via `docker-compose`**. No Azure deployment is needed.
- Use a realistic watchlist (real artists) so the demo reads as a product.

### 5.7 Repository workflow and CI
- Repo: `danielrpof/portfolio` (this repo).
- Changes land through PRs with conventional-commit titles. This mirrors drop-tracker's workflow and is part of the "how I work" story.
- **GitHub Actions on every PR:** lint (ESLint), formatting (Prettier), type check (`tsc`), unit/component tests (Vitest + Testing Library), end-to-end smoke tests (Playwright: both locales render, toggle works, contact form validates), Lighthouse CI (mobile performance budget), bundle size budget.
- Vercel deploys a preview per PR and production from `main`.
- *(Builder call)* **The footer's "pipeline ✓" must be true.** Protect `main`: merges only via PR, with all CI checks required. Every commit Vercel deploys to production has then passed CI. No direct pushes to `main`.

### 5.8 Source repos and links
- `danielrpof/drop-tracker` and `danielrpof/go-automation-runner` are **public**. Proof links point into them directly, and the case study is drafted from drop-tracker's repo contents.
- *(Builder call)* Pin proof links to a commit or tag rather than `main`, so they don't break when files move.

### 5.9 Demo asset ownership
- *(Builder call)* **Daniel records** the video and screenshots, since it needs his own Discord webhook and machine. The featured section and case study are built against placeholders first, then swapped when the assets arrive.
- *(Builder call)* **The Discord notification is rebuilt as an HTML/CSS component** (with EN/ES strings and a subtle entrance animation), not shown as an image. It's sharper on every screen and doubles as a frontend craft showcase. Content mirrors a real drop-tracker embed.


### 5.10 Visual direction
- **Fonts:** Chillax for headings, Satoshi for body (see 5.1).
- **Theme: dark only.** No light mode or theme toggle. Colors are still defined as CSS custom properties so the palette can be tuned in one place. Contrast must still meet WCAG AA.
- **Motion:** animated transitions between sections that are **short, to the point, with flair**: smooth, noticeable moments rather than constant ambient movement. Each transition should finish quickly (roughly under 600ms) and never block reading or scrolling. Reduced-motion users get simple fades or no motion.
- **Layout: "The release."** The homepage is structured like a music release page, echoing drop-tracker's subject:
  - A typographic **cover** in the hero (Daniel's name set as cover art), beside the headline, intro text and CTAs.
  - The sections listed in page order like a **tracklist** (numbering is legitimate because it's the real reading order).
  - A sticky **"Now viewing" bar** (bottom of the screen) that shows the current section and scroll progress and doubles as navigation. On phones it sits in the thumb zone.
  - The metaphor lives in structure and visuals only. Headings and labels stay plain ("Projects", "Skills"). No music puns in copy, no fake play buttons.
- **Palette: "Vinyl sleeve."** A committed oxblood instead of near-black, chrome-silver headings, and one hot-yellow accent:

  | Token | Hex | Role |
  |---|---|---|
  | `--bg` | `#2B0F16` | Page background (oxblood) |
  | `--surface` | `#44161F` | Raised surfaces (burgundy) |
  | `--line` | `#5A2330` | Borders and dividers |
  | `--head` | `#D7DBE2` | Headings (chrome) |
  | `--text` | `#ECE3DE` | Body text |
  | `--muted` | `#B88A92` | Secondary text |
  | `--hi` | `#FFD60A` | The single accent: links, primary buttons, focus, notifications |

- **Atmosphere:** faint grain texture plus concentric record grooves in the background. On the cover, a vinyl record slides partly out from behind the sleeve during the intro.
- **Body font:** Satoshi confirmed. Erode was tried and rejected (read as too close to Times New Roman, and link underlines looked poor).
- **No photo** on the site. The LinkedIn link covers that.
- **Reference mockup:** `docs/design/release-vinyl-mockup.html` (open it in a browser; it defaults to the vinyl palette and Satoshi) is the visual reference for the build. Its copy is draft, and its review toolbar is not part of the site.
- **Signature moment: "needle drop."** The one orchestrated animation on the page, played once on load (about 1.5s in total):
  1. The cover fades in.
  2. The vinyl record slides out from behind the sleeve while spinning, then decelerates and settles (the record has a label and a light sheen so the spin is visible).
  3. Daniel's name sets in on the cover letter by letter as the spin slows.
  4. The headline, intro text and CTAs follow.
  5. The drop-tracker notification fades in last, and its live dot pulses twice. Subtle, not a second big moment.
  - Reduced-motion users see the final state with no animation. The intro must not delay interaction: content is clickable immediately.
  - Reference: `docs/design/intro-mockups.html` (opens on the chosen intro, B; A and C remain as the rejected alternatives).

### 5.11 Site extras
- **Link previews:** one Open Graph / social preview image per language, in the vinyl style, generated at build time (`next/og`). Plus a favicon.
- **Search basics:** per-page titles and descriptions, `sitemap.xml`, `robots.txt`, `hreflang` alternates (see 5.3), and `Person` structured data (JSON-LD).
- **Analytics:** Vercel Web Analytics (free tier, cookie-free, no consent banner needed). Speed Insights optional.
- **Contact form:** explicit success and error states in the site's voice, a hidden honeypot field, and server-side validation. Errors say what went wrong and how to fix it.
- **404 page:** plain wording and a link home, styled like the rest of the site, in both languages.
- **Case study page layout:** designed later with a mockup. Starting direction: a narrow reading column, with the CI pipeline diagram (inline SVG) as the page's standout visual.
- **Repo hygiene:** local development tooling and working notes are git-ignored, so the public repo contains only the site, its docs and its CI.

## 6. Left to the builder

- **Visual style:** decided in 5.10.
- Component structure, folder layout and naming.
- Choice of Lighthouse CI setup and bundle-size tool.
- Whether missing-translation checks use `next-intl` typed messages or a script.
- Exact wording of copy. Daniel reviews all copy in both languages.

## 7. Inputs needed from Daniel

- CV as PDF, in English and Spanish.
- ~~LinkedIn URL and preferred contact email.~~ Provided: LinkedIn `https://www.linkedin.com/in/daniel-restrepo-f`, contact email (stored only in Vercel as `CONTACT_TO_EMAIL`, never in the repo), location Medellín, Colombia.
  - *(Builder call)* The contact form's destination address comes from an environment variable (`CONTACT_TO_EMAIL`) in Vercel, not hard-coded. Where the email is shown on the page, render it in a way that resists simple scrapers (e.g. assembled client-side), with the form as the main contact path.
- Whether `nugget` can be shown.
- Domain name (optional; the `*.vercel.app` subdomain works to start).
- Approval of copy in both languages.

## 8. Timeline and sequencing

- **No launch deadline.** The full site ships as one release rather than an early minimal version.
- *(Builder call)* Order: project foundation and CI/performance gates first, then i18n scaffolding, then content sections. Visual design is decided before any UI-heavy phase begins.
- The case study page layout gets its own mockup when that phase starts.

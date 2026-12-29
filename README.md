# portfolio

A bilingual (English and Spanish) personal portfolio: an intro, a case study, a contact form that sends real email, and downloadable CVs. Built with Next.js, React and next-intl, and deployed on Vercel.

- [Getting started](#getting-started)
- [Scripts](#scripts)
- [Project layout](#project-layout)
- [Environment variables](#environment-variables)
- [Testing](#testing)
- [Operations](#operations)
- [Architecture decisions](#architecture-decisions)

## Getting started

You need Node 24 (see `.nvmrc`) and pnpm 10 (pinned in `package.json`).

```sh
pnpm install
pnpm dev
```

The fonts are fetched before every `dev` and `build`. They are not in this repo, because their license forbids publishing the files ([ADR 0002](docs/adr/0002-fonts-fetched-from-a-private-repo.md)). Without one of the two font variables below, `pnpm dev` and `pnpm build` fail on purpose. Put them in `.env.local`, which the scripts load automatically.

## Scripts

| Command             | What it does                                                         |
| ------------------- | -------------------------------------------------------------------- |
| `pnpm dev`          | Fetches the fonts, then starts the dev server.                       |
| `pnpm build`        | Fetches the fonts, checks the contact env, then builds.              |
| `pnpm start`        | Serves the production build.                                         |
| `pnpm fonts`        | Fetches the fonts only.                                              |
| `pnpm lint`         | ESLint, with no warnings allowed.                                    |
| `pnpm lint:css`     | Stylelint on `src/**/*.css`.                                         |
| `pnpm typecheck`    | Generates route types, then runs `tsc`.                              |
| `pnpm format:check` | Prettier check. `pnpm format` rewrites the files.                    |
| `pnpm test`         | Unit tests (Vitest).                                                 |
| `pnpm test:e2e`     | Browser tests (Playwright) against the production build.             |
| `pnpm lhci`         | Lighthouse CI against the production build.                          |

CI runs all of these on every pull request, plus a check that the links into the author's code still resolve at their pinned commits.

## Project layout

```text
src/
  app/          routes, icons, robots, sitemap, global 404
  components/   UI components
  content/      case study content as typed modules, per language
  messages/     UI strings, en.json and es.json
  lib/          site config, SEO, analytics and other shared logic
  i18n/         locale routing and request config
  proxy.ts      request-time locale routing
scripts/        font fetch, build checks, measurement and asset generators
tests/          unit tests
e2e/            browser tests
docs/adr/       architecture decision records
public/cv/      the CV files
```

`src/lib/site-config.ts` is the one place for the site URL, the launch switch, the social links and the CV paths.

## Environment variables

No variable has a value in this repository.

### Local development (`.env.local`)

- `FONTS_LOCAL_DIR`: a folder that holds the font files. When it is set, the fonts are copied from it.
- `FONTS_REPO_TOKEN`: a read-only token for the private font repo. This is the alternative to `FONTS_LOCAL_DIR`.
- `CONTACT_SENDER=test`: switches on the test sender, which reports a send as done without sending anything.
- `NEXT_PUBLIC_EMAIL_USER` and `NEXT_PUBLIC_EMAIL_DOMAIN`: the two halves of the email address the page shows, before and after the `@`. Any values work locally.

### Vercel

| Variable                                             | Production | Preview |
| ---------------------------------------------------- | :--------: | :-----: |
| `FONTS_REPO_TOKEN`                                   |     ✓      |    ✓    |
| `NEXT_PUBLIC_EMAIL_USER`, `NEXT_PUBLIC_EMAIL_DOMAIN` |     ✓      |    ✓    |
| `RESEND_API_KEY` (server-side)                       |     ✓      |         |
| `CONTACT_TO_EMAIL` (server-side)                     |     ✓      |         |
| `CONTACT_SENDER=test`                                |   never    |    ✓    |

`RESEND_API_KEY` is the key the contact form sends with. `CONTACT_TO_EMAIL` is the inbox that receives the messages. A production build fails if `CONTACT_SENDER` is set.

### CI

`FONTS_REPO_TOKEN` is a repository secret and a Dependabot secret. CI sets `CONTACT_SENDER=test` for the browser tests and uses made-up values for the two email halves. The token expires, and every build fails once it does, so renew it before then.

## Testing

```sh
pnpm test                      # unit tests
pnpm build && pnpm test:e2e    # browser tests against the production build
pnpm build && pnpm lhci        # Lighthouse
```

`LAUNCH_DRY_RUN=1` runs the launch guard as if the site were launched and lists whatever still blocks the launch, without turning the launch switch on. It works with both `pnpm test` and `pnpm test:e2e`.

### Browser tests on Linux

CI runs the browser tests in Linux Chromium, where text renders about 5% wider than on Windows. A check about text fit or line count can pass locally and still fail in CI. To run a spec in the Linux browser, use the Playwright image. The repo code and the site server run on your machine, and only the browser runs in the container. The image and `@playwright/test` must be the same version (1.65.2 here).

1. Start the browser server. It listens on the loopback interface only.

   ```sh
   docker run -d --rm --name pw-linux --init --add-host=host.docker.internal:host-gateway -p 127.0.0.1:3999:3000 mcr.microsoft.com/playwright:v1.65.2-noble /bin/sh -c "npx -y playwright@1.65.2 run-server --port 3000 --host 0.0.0.0"
   ```

   In Git Bash on Windows, run `export MSYS_NO_PATHCONV=1` first. Without it, Git Bash rewrites `/bin/sh` into a Windows path and the container exits at once.

2. Build, then run a spec with both variables set.

   ```sh
   pnpm build
   PW_WS_ENDPOINT=ws://127.0.0.1:3999/ PW_BASE_URL=http://host.docker.internal:3000 pnpm exec playwright test e2e/story.spec.ts
   ```

3. Stop the browser server.

   ```sh
   docker stop pw-linux
   ```

Without the two variables, Playwright uses its own browser as before.

### Pipeline drawing text widths

The text widths in the CI pipeline drawing on the case study page come from a table measured in this same Linux browser (`src/lib/pipeline-widths.ts`). They are measured, not estimated. Measure again after changing a job, a stage label or a gate caption. The layout throws on a label the table lacks, so a change made without measuring fails the tests and the build.

1. Run `pnpm fonts`.
2. Start the browser server as in step 1 above, mapped to port 3999.
3. Run `PW_WS_ENDPOINT=ws://127.0.0.1:3999/ node scripts/measure-pipeline-text.mts`.
4. Format the result with `pnpm exec prettier --write src/lib/pipeline-widths.ts`.
5. Stop the server.

## Operations

### Contact form rate limit

Apply this rule and check it before launch. Until it is applied, the per-instance cap is the only limit, which was accepted on 2026-12-13. Without the rule, one address that sends about 20 valid messages in an hour can leave other visitors on the same server instance seeing the failure line for the rest of that hour.

The rule:

- Requests with method `POST` whose path is `/en` or `/es`.
- Limited to 5 per IP in a 10-minute fixed window.
- Answered with the default 429. Do not choose Deny, which answers 403.

Setting the rule is a manual step for the owner, because `vercel.json` can't declare a rate-limit rule. The in-process cap of 20 sends an hour per server instance is only the backstop.

**Dashboard.** Go to Project, Firewall, Configure, New Rule. Set If Request Path to any of `/en` and `/es`, and Method to equal `POST`. Choose the rate limit action with a 10-minute fixed window, 5 requests, keyed by IP, and keep the default follow-up response. Publish the change.

**CLI.** The list value in the path condition has not been checked against the CLI, so run `vercel firewall rules add --help` first. If the CLI refuses a list for `inc`, use the dashboard instead, or replace that condition with `'{"type":"path","op":"re","value":"^/(en|es)$"}'`.

```sh
vercel firewall rules add "Contact form rate limit" --condition '{"type":"path","op":"inc","value":["/en","/es"]}' --condition '{"type":"method","op":"eq","value":"POST"}' --action rate_limit --rate-limit-window 600 --rate-limit-requests 5 --rate-limit-keys ip --rate-limit-algo fixed_window --yes
vercel firewall publish --confirm-name <project-name>
```

**One-time check.** Send six POSTs to `/en` within ten minutes, each with an empty message. An empty message is invalid, so nothing is sent:

```sh
curl -s -o /dev/null -w '%{http_code}\n' -X POST --data 'message=' <site>/en
```

Confirm the sixth answers 429. After the ten-minute window has passed, repeat with `/es`. If either sixth POST doesn't answer 429, the rule doesn't match that path; fix it in the dashboard.

Counters are kept per region. The form's JavaScript call and its plain form post both use these paths, so the rule covers both.

### Contact canary

Every Monday at 07:23 UTC, and on demand, a workflow (`.github/workflows/contact-canary.yml`) sends one real message through the production form in English, with the name Canary. That's one email a week, and its subject contains "message from Canary", so a mail filter can file it. If the thank-you message doesn't appear, the job fails and GitHub sends a failure email.

A pass proves that the form answered and that the email provider accepted the message. It doesn't prove the message reached the inbox. The message counts against the provider's daily quota and the form's send cap like any other.

- **Run it by hand:** go to Actions, Contact canary, Run workflow, or run `gh workflow run contact-canary.yml`. Do this for the first run after the workflow reaches the default branch, because scheduled runs only start from the default branch.
- **Re-enable it:** GitHub disables scheduled workflows in a public repository after 60 days without activity. To turn it back on, go to Actions, Contact canary, Enable workflow. The failure email goes to whoever last changed the schedule line, as long as their notification settings send Actions failures.
- **Run it locally,** against a local build and without sending email:

  ```sh
  pnpm build
  CANARY_BASE_URL=http://localhost:3000 pnpm exec playwright test -c playwright.canary.config.ts
  ```

  A localhost address starts the production build with the test sender. The workflow never sets `CANARY_BASE_URL`. It takes the address from the site config, so a domain change moves the canary too.

### Production audit

A manual workflow (`.github/workflows/production-audit.yml`) audits the live site. It only reads pages: it never submits the contact form and never sends email. It refuses a base URL that isn't https, is a local address, or ends in `.vercel.app`. So it can run only once the custom domain serves the site.

What it checks:

- **Lighthouse:** on mobile, the median of 3 runs on every page in `pages.json`, with the same gates as CI. Each page must also answer with a good HTTP status.
- **The 404 page:** in both languages (`/en/this-page-does-not-exist` and `/es/esta-pagina-no-existe`), with the performance, accessibility and budget gates. SEO and Best Practices aren't asserted on it, because its error status and noindex are intended.
- **Accessibility:** axe (WCAG A and AA) at 1280 and 390 pixels wide with reduced motion, on every page and on the 404 in both languages. Each scan must show that the colour contrast rule ran on the page.
- **Analytics and URLs:** the analytics page-view request answers 2xx without a redirect, no cookie is set, and every absolute URL in the head is on the audited origin.
- **Deployed commit:** the footer of every page links the deployed commit, and the run fails unless that is the commit the workflow started from.

When to run it: on the live domain, once before the launch pull request and once after it. Each time, run it from `main` after the footer of `/en` links the commit you just merged. If production still serves an older commit, the run fails at its first check; wait for the deploy to finish, then dispatch it again.

```sh
gh workflow run production-audit.yml -f base_url=https://<domain>
```

Leave `base_url` out to audit the site URL from the site config. The run's summary names the audited commit. The Lighthouse reports and the Playwright report are attached to the run as artifacts for 14 days. To find the run for a given commit, use `gh run list --workflow production-audit.yml --commit <sha>`. Don't assume the most recent run is the one for the latest deploy.

#### Manual walkthrough

The audit can't judge the two areas below, so check them yourself on the live domain. Do it in English and in Spanish, on every page and on the 404.

Keyboard only, without the mouse:

- [ ] The Tab order is logical on every page and on the 404.
- [ ] Every control shows a visible focus ring.
- [ ] The skip link comes first and jumps past the top bar.
- [ ] The EN | ES switch works from the keyboard.
- [ ] Both CV links work from the keyboard.
- [ ] The contact form can be reached and used field by field, up to the send button, without a mouse. Send a message only if you want one.
- [ ] There is no focus trap: Tab and Shift+Tab always move on.

Reduced motion:

- [ ] With the operating system setting on, there is no needle-drop or entrance motion, and all content is fully visible on every page and on the 404.
- [ ] With the setting off, the motion plays once.

## Architecture decisions

- [0001: Request-time proxy for locale routing](docs/adr/0001-request-time-proxy-for-locale-routing.md)
- [0002: Fonts fetched from a private repo](docs/adr/0002-fonts-fetched-from-a-private-repo.md)
- [0003: Contact form posts to a server action](docs/adr/0003-contact-form-posts-to-a-server-action.md)
- [0004: Case study content as typed modules](docs/adr/0004-case-study-content-as-typed-modules.md)
- [0005: One not-found page in both languages](docs/adr/0005-one-not-found-page-in-both-languages.md)

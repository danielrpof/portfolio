# portfolio

## Environment

None of these has a value in the repository. Each is set where the table says.

| Name                       | Where it is set                                                                                                                                                      | What it is for                                                                    |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `RESEND_API_KEY`           | Vercel, Production environment only. Server-side.                                                                                                                    | The Resend key the contact form sends with.                                       |
| `CONTACT_TO_EMAIL`         | Vercel, Production environment only. Server-side.                                                                                                                    | The inbox that receives the messages.                                             |
| `CONTACT_SENDER`           | `test` in CI (the e2e step and the Playwright web server), in `.env.local` for local development and in the Vercel Preview environment. Never in Production.        | Switches on the test sender, which reports a send as done without sending. A production build fails if it is set. |
| `NEXT_PUBLIC_EMAIL_USER`   | Vercel. CI uses made-up values.                                                                                                                                      | The part of the email address the page shows before the `@`.                      |
| `NEXT_PUBLIC_EMAIL_DOMAIN` | Vercel. CI uses made-up values.                                                                                                                                      | The part of the email address the page shows after the `@`.                       |

The font token is described in [ADR 0002](docs/adr/0002-fonts-fetched-from-a-private-repo.md).

## Contact form rate limit

Apply this rule and check it before launch. Until it is applied, the per-instance cap is the only limit; this was accepted on 2026-12-13. Without the rule, one address that sends about 20 valid messages in an hour can leave other visitors on the same server instance with the failure line for the rest of that hour.

The rule:

- Requests with method `POST` whose path is `/en` or `/es`.
- Limited to 5 per IP in a 10-minute fixed window.
- Answered with the default 429. Do not choose Deny, which answers 403.

The rule is an owner step because project config in `vercel.json` cannot declare a rate-limit rule. The in-process cap of 20 sends an hour per server instance is only the backstop.

### Dashboard

Project, Firewall, Configure, New Rule. Set If Request Path to any of `/en` and `/es`, and Method to equal `POST`. Choose the rate limit action with a 10-minute fixed window, 5 requests, keyed by IP, and keep the default follow-up response. Publish the change.

### CLI

The list value in the path condition has not been checked against the CLI. Run `vercel firewall rules add --help` first. If the CLI refuses a list for `inc`, use the dashboard route, or replace that condition with `'{"type":"path","op":"re","value":"^/(en|es)$"}'`.

```sh
vercel firewall rules add "Contact form rate limit" --condition '{"type":"path","op":"inc","value":["/en","/es"]}' --condition '{"type":"method","op":"eq","value":"POST"}' --action rate_limit --rate-limit-window 600 --rate-limit-requests 5 --rate-limit-keys ip --rate-limit-algo fixed_window --yes
vercel firewall publish --confirm-name <project-name>
```

### One-time check

Send six POSTs to `/en` within ten minutes with an empty message. The message is invalid, so nothing is sent:

```sh
curl -s -o /dev/null -w '%{http_code}\n' -X POST --data 'message=' <site>/en
```

Confirm the sixth answers 429. Once the ten-minute window has passed, repeat with `/es`. If either sixth POST does not answer 429, the rule does not match that path and must be fixed in the dashboard.

Counters are kept per region. Both the form's JavaScript call and its plain form post use these paths, so the rule covers both.

## Contact canary

Every Monday at 07:23 UTC, and on demand, a workflow (`.github/workflows/contact-canary.yml`) sends one real message through the production form in English, with the name Canary. You get one email a week whose subject contains "message from Canary", so a mail filter can file it. If the thank-you does not appear, the job fails and GitHub emails a failure.

A pass proves that the form answered and the email provider accepted the message. It does not prove the message reached the inbox. The message counts against the provider's daily quota and the form's send cap like any other.

GitHub disables scheduled workflows in a public repository after 60 days without activity. To turn it back on, go to Actions, Contact canary, Enable workflow. The failure email goes to the person who last changed the schedule line, if their notification settings send Actions failures.

To run it by hand, go to Actions, Contact canary, Run workflow, or run `gh workflow run contact-canary.yml`. The first run after the workflow reaches the default branch should be one of these. Scheduled runs only start from the default branch.

To run it locally against a local build, without sending email:

```sh
pnpm build
CANARY_BASE_URL=http://localhost:3000 pnpm exec playwright test -c playwright.canary.config.ts
```

A localhost address starts the production build with the test sender. The workflow never sets `CANARY_BASE_URL`: the address comes from the site config, so a domain change moves the canary too.

## Production audit

A manual workflow (`.github/workflows/production-audit.yml`) audits the live site. It only reads pages: it never submits the contact form and sends no email. It refuses a base URL that is not https, is a local address or ends in `.vercel.app`, so it can run only once the custom domain serves the site.

What it checks:

- Lighthouse on mobile, median of 3 runs, on every page in `pages.json`, with the same gates as CI. Each page must also answer a good HTTP status.
- The 404 page in both languages (`/en/this-page-does-not-exist` and `/es/esta-pagina-no-existe`), with the performance, accessibility and budget gates. SEO and Best Practices are not asserted on it, because its error status and noindex are intended.
- axe, WCAG A and AA, at 1280 and 390 pixels wide with reduced motion, on every page and on the 404 in both languages. Each scan must show that the colour contrast rule ran on the page.
- The analytics page view request answers 2xx without a redirect, no cookie is set, and every absolute URL in the head is on the audited origin.
- Production serves the commit the run was dispatched from. The footer of every page links the deployed commit, and the run fails unless that is the commit the workflow started from.

When to run it: on the live domain before the launch pull request and once after it. Each time, run it from `main`, once the footer of `/en` links the commit you just merged. A run fails at its first check if production still serves an older commit; wait for the deploy to finish and dispatch it again.

To run it:

```sh
gh workflow run production-audit.yml -f base_url=https://<domain>
```

Leave `base_url` out to audit the site URL in the site config. The run's summary names the audited commit. The Lighthouse reports and the Playwright report are attached to the run as artifacts for 14 days. To find the run for one commit, use `gh run list --workflow production-audit.yml --commit <sha>`; never take the most recent run for the latest deploy.

### Walkthrough by hand

The audit cannot judge these two things. Do them yourself on the live domain, in English and in Spanish, on every page and on the 404 (`/en/this-page-does-not-exist` and `/es/esta-pagina-no-existe`).

Keyboard only, without the mouse:

- [ ] The Tab order is logical on every page and on the 404.
- [ ] Every control shows a visible focus ring.
- [ ] The skip link comes first and jumps past the top bar.
- [ ] The EN | ES switch works from the keyboard.
- [ ] Both CV links work from the keyboard.
- [ ] The contact form can be reached and operated, field by field up to the send button, without a mouse. Send a message only if you want one.
- [ ] There is no focus trap: Tab and Shift+Tab always move on.

Reduced motion:

- [ ] With the operating system setting on, there is no needle-drop or entrance motion, and all content is fully visible on every page and on the 404.
- [ ] With the setting off, the motion plays once.

## Browser tests on Linux

CI runs the end-to-end suites in Linux Chromium, where text renders about 5% wider than on Windows. A check about text fit or line count can pass locally and still fail in CI. To run a spec in the Linux browser, use the Playwright image: the repo code and the site server run on your machine, and only the browser runs in the container. The image and `@playwright/test` must be the same version (1.65.2 here).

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

The text widths of the CI pipeline drawing on the case study page come from a table measured in this same browser (`src/lib/pipeline-widths.ts`), so they are measured, not estimated. After changing a job, a stage label or a gate caption, measure again: run `pnpm fonts`, start the browser server from step 1 (map its port to 3999 as there), then run `PW_WS_ENDPOINT=ws://127.0.0.1:3999/ node scripts/measure-pipeline-text.mts`, format the result with `pnpm exec prettier --write src/lib/pipeline-widths.ts` and stop the server as in step 3. The layout throws on a label the table lacks, so a change without measuring fails the tests and the build.

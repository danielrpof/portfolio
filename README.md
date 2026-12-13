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

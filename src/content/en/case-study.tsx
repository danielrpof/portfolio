import { Code, type CaseStudyContent } from '@/content/case-study-content';

// The owner's sign-off on this locale's text. The launch guard blocks the
// launch while it is false.
export const signedOff: boolean = false;

export const content = {
  summary:
    'A self-hosted app that posts to Discord the moment an artist I follow releases something, guest verses and deluxe tracks included.',
  readingMinutes: 10,
  chapters: {
    problem: () => ({
      intro:
        "Streaming apps tell you when an artist puts out an album. They rarely tell you when that artist turns up as a guest on someone else's track, or when a deluxe edition adds songs to a record you already own. I wanted one message, in a Discord channel I already read, for each of those. Drop-tracker checks for releases on a schedule, remembers what it has already announced and posts each one once.",
      body: (
        <>
          <p>
            It follows producers as well as artists, and it covers the guest
            verses and producer credits that Spotify or the artist hide. It is
            built for one person to run: one instance, one Discord channel for
            the alerts and an optional passphrase in front of the API.
          </p>
        </>
      ),
    }),
    demo: (kit) => ({
      intro:
        'Adding an artist to the watchlist, then the alert arriving in Discord. That is the whole loop, from the interface to the notification, and the text description under the video says what it shows.',
      body: kit.block('video'),
    }),
    architecture: (kit) => ({
      intro:
        "One Go binary serves the API and runs the scheduler. PostgreSQL holds the watchlist and an outbox of alerts waiting to be sent, so an alert that hasn't gone out yet survives a restart.",
      body: (
        <>
          {kit.block('layers')}
          <p>
            The scheduler polls two sources, MusicBrainz and Deezer, every 15
            minutes by default and records what it finds in PostgreSQL. The
            notifier reads the outbox and posts each alert to Discord through a
            webhook, and it marks an alert as sent only after Discord has
            accepted it. The response of <Code>GET /status</Code>, which shows
            how each source&apos;s recent polls went, has a written contract:
            the interface&apos;s API client is typed against that document, and
            the Go response structs must match it character for character, so
            renaming a field is a deliberate change made on both sides.
          </p>
        </>
      ),
    }),
    'ci-pipeline': (kit) => ({
      intro: (
        <>
          Every push and pull request runs one workflow of 14 jobs, grouped into
          stages. The Checks stage runs <Code>go vet</Code>, the linter and both
          test suites, backend and frontend. The Security stage scans the
          repository for committed secrets and for known vulnerabilities. The
          Database and boot stage checks that every migration applies cleanly
          and that the previous release still boots against the new schema. The
          Build &amp; scan stage builds the image only after everything above
          has passed, then scans it. The Release stage cuts a version, and only
          on a push to <Code>main</Code> that carries a feature or a fix. The
          Deploy stage runs only when a release was cut. Two jobs run on pull
          requests only: one reports test coverage and the other checks the pull
          request title.
        </>
      ),
      body: (
        <>
          {kit.block('pipeline')}
          <p>
            Three of those jobs run on every push by design:{' '}
            <Code>changes</Code>, <Code>migration-check</Code> and{' '}
            <Code>n1-boot</Code>. The condition lives inside them.{' '}
            <Code>changes</Code> works out whether a migration file changed,{' '}
            <Code>n1-boot</Code> skips its steps when none did, and{' '}
            <Code>migration-check</Code> scans an empty list and says so. They
            are not skipped as whole jobs because a skipped job also skips every
            job that needs it, and the image build waits on them.
          </p>
        </>
      ),
    }),
    infrastructure: (kit) => ({
      intro:
        'The app runs on Azure Container Apps, provisioned with Terraform: one container app held to a single replica, a managed PostgreSQL server and the secrets the app reads. A small bootstrap module, applied once by hand and never destroyed, holds the Terraform state in blob storage and the identity that GitHub Actions signs in with.',
      body: (
        <>
          <p>
            That identity is federated through OIDC, so a job on{' '}
            <Code>main</Code> logs in to Azure without a stored password or key.
            It is a managed identity rather than an app registration, because
            the university tenant denied service-principal and credential
            writes. The federated credential matches only plain jobs on{' '}
            <Code>main</Code>.
          </p>
          <p>
            The deploy job is written to run after each release. It plans the
            change, applies it, waits up to about five minutes for a healthy
            revision of the new image and then calls <Code>/ready</Code> on the
            public URL until it answers ready.
          </p>
          <p>
            The step between plan and apply is a guard. It reads the plan as
            JSON and refuses to go on unless the plan is empty or is one
            in-place update of the container app. A plan that touches anything
            else, the database, the network or the identity for example, stops
            the job before the apply, so a release can move the app to a new
            image and change nothing else.
          </p>
          {kit.block('deployGuard')}
          <p>
            Here is where it stands at the linked commit. I tested the guard
            against fixture plans, and the deploy job had not yet run in CI:
            that commit was a CI change, so it cut no release and the job was
            skipped. Before that, I moved each release to Azure by hand, with an
            image tag bump and a Terraform apply. The first version of the plan
            was a different shape: apply, check the app, run a smoke test and
            destroy everything again. That is where it started, not how it
            deploys now.
          </p>
        </>
      ),
    }),
    'key-decisions': (kit) => ({
      intro:
        'Four decisions are written up as design records in the repository. Each one names the problem, what I chose and what it costs.',
      body: (
        <>
          {kit.ladder({
            kind: 'decision',
            title: 'Poll history lives in memory, not in a table',
            record: '0001',
            problem:
              "The status endpoint needs a record of what each poll cycle did, per source. The obvious design, a table pruned to the last few rows, needs a migration and brings two concurrency hazards, because two scheduled entries would write to it on the same schedule: a prune that deletes the other source's rows and a deadlock between the two prunes.",
            choice:
              'Keep the last few results per source in a ring buffer in the server process, behind a mutex, and point both the poll recorder and the status endpoint at that one store.',
            tradeOff:
              'History is lost on every restart, which is also every deploy, so the interface needs an empty state for the first cycles. It also assumes one instance, because a second would keep its own buffer. Moving to a table later means a migration and a table that starts empty.',
            target: 'adr0001',
          })}
          {kit.ladder({
            kind: 'decision',
            title: 'One outbox, one sender lock',
            record: '0002',
            problem:
              'Digest mode gave the outbox a second sender next to the real-time one. A send marks an alert as sent only after Discord accepts it, and that mark is idempotent, so it stops a double mark but not a double send. Two senders listing the same pending alerts at once would both post them, and switching digest mode on or off during a pass sets up exactly that.',
            choice:
              "Every send takes the notifier's one in-process lock, and the digest send became a method on the notifier instead of a goroutine with its own guard. A send that finds the lock held skips, which is safe because the outbox is persistent and the next pass picks the work up.",
            tradeOff:
              'It only holds for a single instance, since a second would need a lock in the database. A long send makes a due digest skip and wait for a later tick.',
            target: 'adr0002',
          })}
          {kit.ladder({
            kind: 'decision',
            title: 'Acknowledging a digest in two steps',
            record: '0003',
            problem:
              "A digest goes out in chunks. The write that acknowledges one marks its alerts as sent and also advances the digest's schedule slot. Run after every chunk, it would advance the slot after the first one, so if chunk two of three failed, the next check would see the slot as handled and the rest would wait for the next slot: a day on a daily schedule, up to a week on a weekly one.",
            choice: (
              <>
                Two queries. <Code>AckEventsOnly</Code> marks a chunk&apos;s
                alerts as sent and touches no setting, and runs for every chunk
                but the last. <Code>AckDigestBatch</Code> keeps its shape and
                runs once, on the final chunk, so it is the only write that
                moves the schedule. A run that stops early never reaches it, so
                the digest stays due and the next check continues from what is
                left in the outbox.
              </>
            ),
            tradeOff:
              'A cancel or timeout after Discord accepted a chunk but before that chunk is marked re-sends it in a later digest, now with one such window per chunk instead of one per digest.',
            target: 'adr0003',
          })}
          {kit.ladder({
            kind: 'decision',
            title: 'A tag cap enforced by a trigger',
            record: '0004',
            problem: (
              <>
                An artist can have at most 10 tags, and the database itself had
                to refuse an 11th, even if the API&apos;s own check is bypassed.
                A <Code>CHECK</Code> cannot count rows, and a plain count in a
                trigger has three traps: two concurrent attaches can both see 9
                and insert, a before-insert trigger runs before{' '}
                <Code>ON CONFLICT</Code> so re-attaching an existing tag fails
                at 10 instead of doing nothing, and a merge that inserts before
                it deletes briefly holds 11.
              </>
            ),
            choice: (
              <>
                A <Code>BEFORE INSERT</Code> trigger on the{' '}
                <Code>artist_tags</Code> table that returns early when the link
                already exists, then locks the artist&apos;s row with{' '}
                <Code>FOR NO KEY UPDATE</Code> so concurrent attaches for one
                artist queue up, then counts and raises a{' '}
                <Code>check_violation</Code> at 10. Merges never insert: they
                delete or rewrite links, so the count never goes up during one.
              </>
            ),
            tradeOff:
              'Any code that moves links between tags must update or delete first, never insert and then delete. The trigger also needed two follow-up fixes, recorded as amendments in the same file.',
            target: 'adr0004',
          })}
        </>
      ),
    }),
    bugs: (kit) => ({
      intro:
        'Three bugs, each told from the two files linked beside it: the one that was fixed and the test that keeps it fixed.',
      body: (
        <>
          {kit.ladder({
            kind: 'bug',
            title: 'A passphrase set in the host shell reached nothing',
            symptom:
              'The instance passphrase gate stayed inert, and nothing showed it.',
            cause: (
              <>
                A passphrase exported in the host shell reached nothing: Compose
                forwards no host variable it is not told about, and the file
                referenced none. The file&apos;s comment records the other half
                too, the operator&apos;s <Code>.env</Code> missing the line
                entirely.
              </>
            ),
            fix: (
              <>
                The file now passes <Code>INSTANCE_PASSPHRASE</Code> through,
                resolved from the host shell first and then the project{' '}
                <Code>.env</Code>, alongside <Code>env_file</Code>.
              </>
            ),
            guarded: (
              <>
                Every boot logs exactly one line saying whether the gate is
                active or inert. The active line never carries the passphrase or
                its length, the inert line names the <Code>.env</Code> file, and
                a test pins all three.
              </>
            ),
            fixTarget: 'composeFile',
            testTarget: 'serverMainTest',
          })}
          {kit.ladder({
            kind: 'bug',
            title:
              'Error redaction only understood URL-style connection strings',
            symptom:
              'A password in the keyword/value form, or passed as a query parameter, was out of reach of the redaction.',
            cause:
              'The URL pattern requires an @, so it structurally cannot reach either shape. The configuration puts no format constraint on the connection string, and both forms are accepted.',
            fix: (
              <>
                A second pattern replaces any <Code>password=</Code> assignment
                in every spelling libpq accepts: spaces around the{' '}
                <Code>=</Code>, single quotes, any case. It runs after the URL
                strip, keeps neighbouring parameters such as{' '}
                <Code>sslmode=disable</Code>, and relies on no driver&apos;s own
                redaction.
              </>
            ),
            guarded:
              'One shared list of every accepted connection-string form runs through both redaction helpers, each wrapped as a driver error with text on both sides, so a form added for one is checked against the other.',
            fixTarget: 'migrateGo',
            testTarget: 'redactTest',
          })}
          {kit.ladder({
            kind: 'bug',
            title: 'The notify pass that hung forever',
            symptom: (
              <>
                Every later poll cycle logged{' '}
                <Code>skipping notify pass: already in progress</Code> for the
                life of the process, and no notification was delivered again.
              </>
            ),
            cause:
              'With no deadline anywhere in the chain, a database call on a connection that never answered parked the pass forever while it held the notifying guard.',
            fix: 'Each database call in the pass, the settings read included, now runs under its own 10-second bound: per call, not per pass. Shutdown cancellation still propagates.',
            guarded:
              'Tests with a database that never answers check that the pass returns, that the next pass on the same notifier recovers, that cancellation still propagates and that an unresponsive settings read cannot hold the guard.',
            fixTarget: 'notifierGo',
            testTarget: 'notifierTimeoutTest',
          })}
        </>
      ),
    }),
    'whats-next': (kit) => ({
      intro:
        'Drop-tracker runs as a single instance on purpose: the sender lock and the in-memory poll history both rely on it. Running a second instance would start with moving that lock into the database.',
      body: (
        <>
          <p>
            Two smaller limits remain, both described above. In digest mode, a
            chunk that Discord accepted but that a cancel or timeout kept from
            being marked as sent goes out again in a later digest, a window the
            design accepts. And the deploy job had not run in CI at the linked
            commit: its first real run was still ahead, and its guard had only
            been tested against fixture plans.
          </p>
          {kit.block('ending')}
        </>
      ),
    }),
  },
} satisfies CaseStudyContent;

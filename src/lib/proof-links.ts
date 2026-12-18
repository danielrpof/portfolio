// Every link from this site into the author's own code is built here, so a
// claim on the page always opens the exact files that back it.
//
// Plain data and pure functions with relative imports only, because Node
// (type stripping) and the checks that run without a build import this file.
// No enums and no path aliases.

export const OWNER = 'danielrpof';

export const PROOF_REPOS = [
  'drop-tracker',
  'go-automation-runner',
  'portfolio',
] as const;

export type ProofRepo = (typeof PROOF_REPOS)[number];

// One full commit per repo. Each pin must be a commit reachable from that
// repo's default branch (a commit that only lives on a squash-merged branch
// would vanish), and it is bumped by hand: change one value, and every proof
// link of that repo follows.
export const PINS = {
  'drop-tracker': 'dce43947cea00b2aadd5c5343924cb61e5ec7f34',
  'go-automation-runner': '7fb45ce0470600f02a0ece2b81d9317a3698a14b',
  portfolio: '2e090e86f906e7a1534c24ab33cc2eaaf4c6fa84',
} as const satisfies Record<ProofRepo, string>;

export type ProofTarget = {
  repo: ProofRepo;
  kind: 'blob' | 'tree';
  path: string;
};

// Product code only. Paths name a file ('blob') or a folder ('tree') at the pin.
export const proofTargets = {
  react: {
    repo: 'drop-tracker',
    kind: 'tree',
    path: 'web/app/components/watchlist',
  },
  typescript: {
    repo: 'drop-tracker',
    kind: 'blob',
    path: 'web/app/lib/api.ts',
  },
  css: {
    repo: 'portfolio',
    kind: 'blob',
    path: 'src/components/Hero/HeroCover.module.css',
  },
  vitest: { repo: 'drop-tracker', kind: 'blob', path: 'web/vitest.config.ts' },
  go: { repo: 'drop-tracker', kind: 'tree', path: 'internal/notifier' },
  restApis: { repo: 'drop-tracker', kind: 'tree', path: 'internal/httpserver' },
  auth: { repo: 'drop-tracker', kind: 'tree', path: 'internal/authgate' },
  postgresql: { repo: 'drop-tracker', kind: 'tree', path: 'queries' },
  migrations: {
    repo: 'drop-tracker',
    kind: 'tree',
    path: 'internal/db/migrations',
  },
  sqlc: { repo: 'drop-tracker', kind: 'tree', path: 'internal/db/sqlc' },
  docker: { repo: 'drop-tracker', kind: 'blob', path: 'Dockerfile' },
  githubActions: {
    repo: 'drop-tracker',
    kind: 'blob',
    path: '.github/workflows/full-pipeline.yml',
  },
  terraform: { repo: 'drop-tracker', kind: 'tree', path: 'infra/root' },
  azure: { repo: 'drop-tracker', kind: 'blob', path: 'infra/root/app.tf' },
  ciPipeline: {
    repo: 'drop-tracker',
    kind: 'blob',
    path: '.github/workflows/full-pipeline.yml',
  },
  designRecords: { repo: 'drop-tracker', kind: 'tree', path: 'docs/adr' },
  adr0001: {
    repo: 'drop-tracker',
    kind: 'blob',
    path: 'docs/adr/0001-in-process-ring-buffer-for-poll-run-history.md',
  },
  adr0002: {
    repo: 'drop-tracker',
    kind: 'blob',
    path: 'docs/adr/0002-one-outbox-one-sender-lock.md',
  },
  adr0003: {
    repo: 'drop-tracker',
    kind: 'blob',
    path: 'docs/adr/0003-digest-ack-splits-event-ack-from-completion.md',
  },
  adr0004: {
    repo: 'drop-tracker',
    kind: 'blob',
    path: 'docs/adr/0004-per-artist-tag-cap-trigger.md',
  },
  composeFile: {
    repo: 'drop-tracker',
    kind: 'blob',
    path: 'docker-compose.yml',
  },
  serverMainTest: {
    repo: 'drop-tracker',
    kind: 'blob',
    path: 'cmd/server/main_test.go',
  },
  migrateGo: {
    repo: 'drop-tracker',
    kind: 'blob',
    path: 'internal/db/migrate.go',
  },
  redactTest: {
    repo: 'drop-tracker',
    kind: 'blob',
    path: 'internal/db/redact_test.go',
  },
  notifierGo: {
    repo: 'drop-tracker',
    kind: 'blob',
    path: 'internal/notifier/notifier.go',
  },
  notifierTimeoutTest: {
    repo: 'drop-tracker',
    kind: 'blob',
    path: 'internal/notifier/timeout_test.go',
  },
} as const satisfies Record<string, ProofTarget>;

export type ProofTargetId = keyof typeof proofTargets;

// A pull request cannot be pinned to a commit, but its number never changes.
export const PULL_REQUEST = { repo: 'drop-tracker', number: 21 } as const;

const GITHUB = 'https://github.com';

export function proofUrl(id: ProofTargetId): string {
  const { repo, kind, path }: ProofTarget = proofTargets[id];
  return `${GITHUB}/${OWNER}/${repo}/${kind}/${PINS[repo]}/${path}`;
}

// The repo's home page. It backs no specific claim, so it is not pinned.
export function repoUrl(repo: ProofRepo): string {
  return `${GITHUB}/${OWNER}/${repo}`;
}

export function pullRequestUrl(): string {
  return `${repoUrl(PULL_REQUEST.repo)}/pull/${PULL_REQUEST.number}`;
}

export function allProofUrls(): string[] {
  const ids = Object.keys(proofTargets) as ProofTargetId[];
  return [...ids.map(proofUrl), pullRequestUrl()];
}

// The key of the `Proof.where` message that names the repo in a link's hint.
export function hintTarget(
  repo: ProofRepo,
): 'dropTracker' | 'runner' | 'portfolio' {
  switch (repo) {
    case 'drop-tracker':
      return 'dropTracker';
    case 'go-automation-runner':
      return 'runner';
    case 'portfolio':
      return 'portfolio';
  }
}

export type HrefClass =
  'pinned' | 'repo-root' | 'pull' | 'commit' | 'outside' | 'violation';

const FULL_SHA = /^[0-9a-f]{40}$/;
const DIGITS = /^\d+$/;
const GIT_SUFFIX = /\.git$/i;

// Every host that serves the repos' files or data. The links this module
// builds only use github.com.
const GITHUB_HOSTS = new Set([
  'github.com',
  'github.dev',
  'codeload.github.com',
  'raw.githubusercontent.com',
  'api.github.com',
]);

// Sorts a link by what it points at. Links outside the three repos are not
// this module's business ('outside'); a link into them that is not a file or
// folder at the repo's current pin, a repo home page, a pull request or a full
// commit is a 'violation'. GitHub ignores the case of an account or repo name,
// accepts the www host and redirects plain http, so none of those get a link
// past the check. The other GitHub hosts (the web editor, the zip download,
// the raw file and the API) and a repo name that ends in .git also count as
// links into the repos, and are never allowed. Never throws.
export function classifyHref(href: string): HrefClass {
  if (!URL.canParse(href)) return 'outside';
  const url = new URL(href);
  const host = url.hostname.replace(/^www\./, '');
  if (
    (url.protocol !== 'https:' && url.protocol !== 'http:') ||
    !GITHUB_HOSTS.has(host)
  ) {
    return 'outside';
  }
  const segments = url.pathname.split('/').filter((segment) => segment !== '');
  if (host === 'api.github.com' && segments[0] === 'repos') segments.shift();
  const [owner = '', rawName = '', kind, ref, ...rest] = segments;
  const hasGitSuffix = GIT_SUFFIX.test(rawName);
  const repoName = rawName.replace(GIT_SUFFIX, '');
  const repo = PROOF_REPOS.find((name) => name === repoName.toLowerCase());
  if (owner.toLowerCase() !== OWNER || repo === undefined) return 'outside';
  if (host !== 'github.com' || hasGitSuffix) return 'violation';
  if (url.protocol !== 'https:') return 'violation';
  if (url.hash !== '' || url.search !== '') return 'violation';
  if (kind === undefined) return 'repo-root';
  if (
    (kind === 'blob' || kind === 'tree') &&
    ref === PINS[repo] &&
    rest.length > 0
  ) {
    return 'pinned';
  }
  if (kind === 'pull' && DIGITS.test(ref ?? '') && rest.length === 0) {
    return 'pull';
  }
  if (kind === 'commit' && FULL_SHA.test(ref ?? '') && rest.length === 0) {
    return 'commit';
  }
  return 'violation';
}

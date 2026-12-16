// Proves that every proof link the site builds still points at something real.
//
// For each repo in src/lib/proof-links.ts it asks the GitHub API whether
//   - every pinned file exists at the pinned commit, and every folder is a
//     folder (a 'blob' target must be a file, a 'tree' target a folder),
//   - the pinned commit is reachable from the repo's default branch (the
//     branch is asked of the API, never assumed), and
//   - the pull request the site links to is merged.
//
// It needs GITHUB_TOKEN (the built-in workflow token is enough: it only reads
// public repos). CI runs it on every push to main and, on a pull request, when
// the proof module or this script changes; a weekly workflow runs it too. Run
// it by hand before launch with
//   GITHUB_TOKEN="$(gh auth token)" node scripts/check-proof-links.mts
//
// Each request times out after 15 seconds. A request that fails for a reason
// that cannot mean the target is gone (no response, a timeout, a 429, a server
// error or a rate-limited 403) is tried up to three times, waiting 1 s and then
// 2 s; a 404 or any other client error is reported at once. A request that
// still fails after the third try is reported like any other problem.
//
// Problems name the repo, path and reason, never the token or any header.

import path from 'node:path';
import {
  OWNER,
  PINS,
  proofTargets,
  PROOF_REPOS,
  PULL_REQUEST,
  type ProofTarget,
} from '../src/lib/proof-links.ts';

const API = 'https://api.github.com';

const REQUEST_TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;

export type CheckOptions = {
  token: string;
  fetcher?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
};

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

// A reply that says "try later" rather than "this is not here".
function isRetryable(response: Response): boolean {
  const { status, headers } = response;
  if (status === 429 || status >= 500) return true;
  return (
    status === 403 &&
    (headers.has('retry-after') || headers.get('x-ratelimit-remaining') === '0')
  );
}

type TreeResponse = {
  truncated?: boolean;
  tree?: { path: string; type: string }[];
};

export async function checkProofLinks({
  token,
  fetcher = fetch,
  sleep = wait,
  timeoutMs = REQUEST_TIMEOUT_MS,
}: CheckOptions): Promise<string[]> {
  if (!token) {
    throw new Error(
      'proof links: GITHUB_TOKEN is not set. Export a token that can read public repositories.',
    );
  }

  const problems: string[] = [];

  async function fetchWithRetry(
    url: string,
    init: RequestInit,
  ): Promise<Response> {
    for (let attempt = 0; ; attempt += 1) {
      const last = attempt === MAX_ATTEMPTS - 1;
      try {
        const response = await fetcher(url, {
          ...init,
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (last || !isRetryable(response)) return response;
        await response.body?.cancel().catch(() => {});
      } catch (error) {
        if (last) throw error;
      }
      await sleep(1000 * 2 ** attempt);
    }
  }

  // Only GET requests. A failed request is reported by status, never by its
  // headers, so the token cannot reach a log.
  async function get(
    route: string,
    label: string,
  ): Promise<{ status: number; body: unknown } | undefined> {
    let response: Response;
    try {
      response = await fetchWithRetry(`${API}${route}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'portfolio-proof-check',
        },
      });
    } catch {
      problems.push(`${label}: the request failed before a response arrived`);
      return undefined;
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      body = undefined;
    }
    return { status: response.status, body };
  }

  const targets = Object.values(proofTargets) as ProofTarget[];

  for (const repo of PROOF_REPOS) {
    const sha = PINS[repo];
    const own = targets.filter((target) => target.repo === repo);

    if (own.length > 0) {
      const tree = await get(
        `/repos/${OWNER}/${repo}/git/trees/${sha}?recursive=1`,
        `${repo}: tree at the pinned commit`,
      );
      if (tree !== undefined) {
        const body = tree.body as TreeResponse | undefined;
        if (tree.status !== 200 || body === undefined) {
          problems.push(
            `${repo}: tree at the pinned commit returned HTTP ${tree.status}`,
          );
        } else if (body.truncated === true) {
          problems.push(
            `${repo}: tree at the pinned commit is truncated, so paths cannot be proven`,
          );
        } else {
          const types = new Map(
            (body.tree ?? []).map((entry) => [entry.path, entry.type]),
          );
          for (const { kind, path: target } of own) {
            const found = types.get(target);
            if (found === undefined) {
              problems.push(`${repo}: ${kind} ${target} is missing at the pin`);
            } else if (found !== kind) {
              problems.push(
                `${repo}: ${target} is a ${found} at the pin, but the site links it as a ${kind}`,
              );
            }
          }
        }
      }
    }

    const info = await get(`/repos/${OWNER}/${repo}`, `${repo}: repository`);
    const branch = (info?.body as { default_branch?: unknown } | undefined)
      ?.default_branch;
    if (info !== undefined && info.status !== 200) {
      problems.push(
        `${repo}: the repository lookup returned HTTP ${info.status}`,
      );
    } else if (info !== undefined && typeof branch !== 'string') {
      problems.push(
        `${repo}: the repository has no default branch to compare with`,
      );
    }

    const compare =
      typeof branch === 'string' && info?.status === 200
        ? await get(
            `/repos/${OWNER}/${repo}/compare/${sha}...${encodeURIComponent(branch)}`,
            `${repo}: pin against the default branch`,
          )
        : undefined;
    if (compare !== undefined) {
      const status = (compare.body as { status?: string } | undefined)?.status;
      if (compare.status !== 200) {
        problems.push(
          `${repo}: comparing the pin with the default branch returned HTTP ${compare.status}`,
        );
      } else if (status !== 'identical' && status !== 'ahead') {
        problems.push(
          `${repo}: the pin is not reachable from the default branch (compare status ${String(status)})`,
        );
      }
    }
  }

  const pull = await get(
    `/repos/${OWNER}/${PULL_REQUEST.repo}/pulls/${PULL_REQUEST.number}`,
    `${PULL_REQUEST.repo}: pull request ${PULL_REQUEST.number}`,
  );
  if (pull !== undefined) {
    const merged = (pull.body as { merged?: boolean } | undefined)?.merged;
    if (pull.status !== 200) {
      problems.push(
        `${PULL_REQUEST.repo}: pull request ${PULL_REQUEST.number} returned HTTP ${pull.status}`,
      );
    } else if (merged !== true) {
      problems.push(
        `${PULL_REQUEST.repo}: pull request ${PULL_REQUEST.number} is not merged`,
      );
    }
  }

  return problems;
}

async function main() {
  try {
    const problems = await checkProofLinks({
      token: process.env.GITHUB_TOKEN ?? '',
    });
    if (problems.length > 0) {
      for (const problem of problems) console.error(problem);
      process.exitCode = 1;
      return;
    }
    const count = Object.keys(proofTargets).length;
    console.log(
      `proof links: ${count} targets, ${PROOF_REPOS.length} pins and pull request ${PULL_REQUEST.number} all check out`,
    );
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}

if (import.meta.filename === path.resolve(process.argv[1] ?? '')) {
  await main();
}

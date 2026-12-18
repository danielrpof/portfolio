// Proves that every proof link the site builds still points at something real.
//
// For each repo in src/lib/proof-links.ts it asks the GitHub API whether
//   - every pinned file exists at the pinned commit, and every folder is a
//     folder (a 'blob' target must be a file, a 'tree' target a folder),
//   - the pinned commit is reachable from the repo's default branch (the
//     branch is asked of the API, never assumed), and
//   - the pull request the site links to is merged, and
//   - the CI pipeline in drop-tracker's full-pipeline.yml at its pin still has
//     the jobs, the `needs` lists and the job-level `if` gates that
//     src/lib/pipeline-graph.ts records (exactly 14 jobs; anything it cannot
//     read as that shape is a problem too), and
//   - every excerpt in src/lib/excerpts.ts is, line for line, the file at the
//     pin starting at its declared line (a changed line, a shifted range or a
//     range past the end of the file is a problem naming the path, the start
//     line and the first differing line). Each file is fetched once per run, so
//     the job-graph check and the excerpt check read the same text.
//
// It needs GITHUB_TOKEN (the built-in workflow token is enough: it only reads
// public repos). CI runs it on every push to main and, on a pull request, when
// the proof data or this script changes; a weekly workflow runs it too. Both
// install the dependencies first, because this script imports the `yaml`
// package. Run it by hand before launch with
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
import { parse } from 'yaml';
import { excerpts, type Excerpt } from '../src/lib/excerpts.ts';
import { pipelineGraph, type PipelineJob } from '../src/lib/pipeline-graph.ts';
import {
  OWNER,
  PINS,
  proofTargets,
  PROOF_REPOS,
  PULL_REQUEST,
  type ProofRepo,
  type ProofTarget,
} from '../src/lib/proof-links.ts';

const API = 'https://api.github.com';

const REQUEST_TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;

const WORKFLOW_REPO = 'drop-tracker';
const WORKFLOW_PATH = '.github/workflows/full-pipeline.yml';
const WORKFLOW_JOB_COUNT = 14;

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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// `${{ expr }}` and `expr` mean the same to the workflow runner.
const gateExpression = (value: string) =>
  value.replace(/^\s*\$\{\{\s*([\s\S]*?)\s*\}\}\s*$/, '$1').trim();

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((item, index) => item === b[index]);

// Compares a workflow file with the job graph: the job ids, each job's `needs`
// and each job's job-level `if`. Pure, so it runs on a fixture in tests. It
// fails closed: text that is not YAML, a missing `jobs` map, a job that is not
// a map and a job count other than 14 are all problems.
export function checkWorkflow(text: string): string[] {
  const where = `${WORKFLOW_REPO}: ${WORKFLOW_PATH}`;
  let doc: unknown;
  try {
    doc = parse(text);
  } catch {
    return [`${where} could not be parsed as YAML`];
  }
  const jobs = isRecord(doc) ? doc.jobs : undefined;
  if (!isRecord(jobs)) {
    return [`${where} has no jobs map`];
  }

  const problems: string[] = [];
  const found = Object.keys(jobs).sort();
  const want: string[] = pipelineGraph.jobs.map((job) => job.id).sort();

  if (found.length !== WORKFLOW_JOB_COUNT) {
    problems.push(
      `${where} has ${found.length} jobs, expected ${WORKFLOW_JOB_COUNT}`,
    );
  }
  for (const id of want) {
    if (!found.includes(id)) problems.push(`${where}: job ${id} is missing`);
  }
  for (const id of found) {
    if (!want.includes(id)) {
      problems.push(`${where}: job ${id} is not in the job graph`);
    }
  }

  for (const job of pipelineGraph.jobs as readonly PipelineJob[]) {
    if (!Object.hasOwn(jobs, job.id)) continue;
    const actual = jobs[job.id];
    if (!isRecord(actual)) {
      problems.push(`${where}: job ${job.id} is not a map`);
      continue;
    }

    const rawNeeds = actual.needs;
    const needs =
      rawNeeds === undefined
        ? []
        : typeof rawNeeds === 'string'
          ? [rawNeeds]
          : Array.isArray(rawNeeds) &&
              rawNeeds.every((item) => typeof item === 'string')
            ? (rawNeeds as string[])
            : undefined;
    if (needs === undefined) {
      problems.push(
        `${where}: job ${job.id} has a needs value of another shape`,
      );
    } else {
      const have = [...needs].sort();
      const expected = [...job.needs].sort();
      if (!sameList(have, expected)) {
        problems.push(
          `${where}: job ${job.id} needs [${have.join(', ')}], the graph has [${expected.join(', ')}]`,
        );
      }
    }

    const rawIf = actual.if;
    if (rawIf !== undefined && typeof rawIf !== 'string') {
      problems.push(`${where}: job ${job.id} has an if value of another shape`);
    } else {
      const have = rawIf === undefined ? '' : gateExpression(rawIf);
      const expected = job.ifGate ?? '';
      if (have !== expected) {
        problems.push(
          `${where}: job ${job.id} has the job-level if "${have}", the graph has "${expected}"`,
        );
      }
    }
  }

  return problems;
}

// Compares a stored excerpt with a file's text: every stored line must equal
// the file's line from `startLine` on, and the range must not run past the end
// of the file. Pure, so it runs on any text in tests and twice on the same text
// gives equal lists. A problem names the path, the start line and the first
// differing line number.
export function checkExcerpt(
  id: string,
  excerpt: Excerpt,
  text: string,
): string[] {
  const { repo, path: file } = proofTargets[excerpt.target];
  const where = `${repo}: ${file} excerpt ${id} (start line ${excerpt.startLine})`;
  const have = text.split(/\r?\n/);

  for (const [index, line] of excerpt.lines.entries()) {
    const number = excerpt.startLine + index;
    const actual = have[number - 1];
    if (actual === undefined) {
      return [
        `${where}: the file ends before line ${number}, first differing line ${number}`,
      ];
    }
    if (actual !== line) {
      return [`${where}: first differing line ${number}`];
    }
  }
  return [];
}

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
  async function request(
    route: string,
    label: string,
    accept: string,
  ): Promise<Response | undefined> {
    try {
      return await fetchWithRetry(`${API}${route}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: accept,
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'portfolio-proof-check',
        },
      });
    } catch {
      problems.push(`${label}: the request failed before a response arrived`);
      return undefined;
    }
  }

  async function get(
    route: string,
    label: string,
  ): Promise<{ status: number; body: unknown } | undefined> {
    const response = await request(route, label, 'application/vnd.github+json');
    if (response === undefined) return undefined;
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      body = undefined;
    }
    return { status: response.status, body };
  }

  // The same, for a file's raw text.
  async function getText(
    route: string,
    label: string,
  ): Promise<{ status: number; text: string | undefined } | undefined> {
    const response = await request(
      route,
      label,
      'application/vnd.github.raw+json',
    );
    if (response === undefined) return undefined;
    let text: string | undefined;
    try {
      text = await response.text();
    } catch {
      text = undefined;
    }
    return { status: response.status, text };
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

  // Each file is fetched once per run: the job-graph check and the excerpt
  // check read the same text, so they cannot disagree about the version.
  const texts = new Map<
    string,
    Promise<{ status: number; text: string | undefined } | undefined>
  >();
  function fileText(repo: ProofRepo, file: string) {
    const key = `${repo}/${file}`;
    let pending = texts.get(key);
    if (pending === undefined) {
      pending = getText(
        `/repos/${OWNER}/${repo}/contents/${file}?ref=${PINS[repo]}`,
        `${repo}: ${file} at the pinned commit`,
      );
      texts.set(key, pending);
    }
    return pending;
  }

  const workflow = await fileText(WORKFLOW_REPO, WORKFLOW_PATH);
  if (workflow !== undefined) {
    if (workflow.status !== 200 || workflow.text === undefined) {
      problems.push(
        `${WORKFLOW_REPO}: ${WORKFLOW_PATH} at the pinned commit returned HTTP ${workflow.status}`,
      );
    } else {
      problems.push(...checkWorkflow(workflow.text));
    }
  }

  for (const [id, excerpt] of Object.entries(excerpts) as [string, Excerpt][]) {
    const { repo, path: file } = proofTargets[excerpt.target];
    const source = await fileText(repo, file);
    if (source === undefined) continue;
    if (source.status !== 200 || source.text === undefined) {
      // The workflow's own failure was already reported above.
      if (!(repo === WORKFLOW_REPO && file === WORKFLOW_PATH)) {
        problems.push(
          `${repo}: ${file} at the pinned commit returned HTTP ${source.status}`,
        );
      }
    } else {
      problems.push(...checkExcerpt(id, excerpt, source.text));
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
      `proof links: ${count} targets, ${PROOF_REPOS.length} pins, pull request ${PULL_REQUEST.number} and the ${WORKFLOW_JOB_COUNT}-job pipeline all check out`,
    );
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}

if (import.meta.filename === path.resolve(process.argv[1] ?? '')) {
  await main();
}

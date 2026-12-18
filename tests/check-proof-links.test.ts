// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  checkExcerpt,
  checkProofLinks,
} from '../scripts/check-proof-links.mts';
import { excerpts } from '../src/lib/excerpts.ts';
import {
  OWNER,
  PINS,
  proofTargets,
  PROOF_REPOS,
  type ProofTarget,
} from '../src/lib/proof-links.ts';

const TOKEN = 'ghp_synthetic-token-value-1234567890';

// The workflow at the pin, reduced to its keys and its `needs` and `if` lines.
const workflowFixture = readFileSync(
  new URL('./fixtures/pipeline-jobs.yml', import.meta.url),
  'utf8',
);

const guard = excerpts.deployGuard;

// The fixture, then padding up to the line before the excerpt, then the
// excerpt's own lines as one more step of the deploy job. It stays valid
// YAML, so one text serves both the job-graph check and the excerpt check.
function workflowWithExcerpt(
  startLine: number = guard.startLine,
  lines: readonly string[] = guard.lines,
) {
  const text = workflowFixture.replace(/\r?\n$/, '').split(/\r?\n/);
  while (text.length < startLine - 1) text.push('      # padding');
  return [...text, ...lines].join('\n') + '\n';
}

const workflowAtPin = workflowWithExcerpt();

const WORKFLOW_ROUTE = `/repos/${OWNER}/drop-tracker/contents/.github/workflows/full-pipeline.yml?ref=${PINS['drop-tracker']}`;

type Reply = {
  status: number;
  body: unknown;
  // A raw file body; sent as it is, where `body` is sent as JSON.
  text?: string;
  headers?: Record<string, string>;
};
type Request = {
  url: string;
  method?: string;
  headers: Headers;
  signal?: AbortSignal | null;
};

const targets = Object.values(proofTargets) as ProofTarget[];

function treeFor(repo: string) {
  return {
    truncated: false,
    tree: targets
      .filter((target) => target.repo === repo)
      .map((target) => ({ path: target.path, type: target.kind })),
  };
}

// Answers every route the checker uses with a healthy reply, unless the test
// supplies a different one for that route.
function fakeFetcher(override?: (route: string) => Reply | undefined) {
  const requests: Request[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    requests.push({
      url,
      method: init?.method,
      headers: new Headers(init?.headers),
      signal: init?.signal,
    });
    const route = url.replace('https://api.github.com', '');
    const replaced = override?.(route);
    const reply = replaced ?? defaultReply(route);
    return new Response(reply.text ?? JSON.stringify(reply.body), {
      status: reply.status,
      headers: reply.headers,
    });
  }) as typeof fetch;
  return { fetcher, requests };
}

function defaultReply(route: string): Reply {
  if (route === WORKFLOW_ROUTE) {
    return { status: 200, body: undefined, text: workflowAtPin };
  }
  const tree = route.match(/^\/repos\/[^/]+\/([^/]+)\/git\/trees\//);
  if (tree) return { status: 200, body: treeFor(tree[1]) };
  if (/^\/repos\/[^/]+\/[^/]+$/.test(route)) {
    return { status: 200, body: { default_branch: 'main' } };
  }
  if (route.includes('/compare/')) {
    return { status: 200, body: { status: 'identical' } };
  }
  if (route.includes('/pulls/')) return { status: 200, body: { merged: true } };
  return { status: 404, body: { message: 'Not Found' } };
}

// Waits go through a recorder, so no test waits for real.
async function run(override?: (route: string) => Reply | undefined) {
  const { fetcher, requests } = fakeFetcher(override);
  const sleeps: number[] = [];
  const sleep = async (ms: number) => {
    sleeps.push(ms);
  };
  const problems = await checkProofLinks({ token: TOKEN, fetcher, sleep });
  return { problems, requests, sleeps };
}

// Answers the routes that `match` picks with the replies in order (the last
// one repeats), and counts how often those routes were asked.
function sequence(match: (route: string) => boolean, replies: Reply[]) {
  const state = { calls: 0 };
  const override = (route: string): Reply | undefined => {
    if (!match(route)) return undefined;
    const reply = replies[Math.min(state.calls, replies.length - 1)];
    state.calls += 1;
    return reply;
  };
  return { override, state };
}

const isDropTrackerTree = (route: string) =>
  route.includes('/drop-tracker/git/trees/');

describe('checkProofLinks', () => {
  it('reports no problem when everything exists at its pin', async () => {
    const { problems } = await run();
    expect(problems).toEqual([]);
  });

  it('asks for one tree per repo with targets, one compare per repo and the pull request', async () => {
    const { requests } = await run();
    const routes = requests.map((r) =>
      r.url.replace('https://api.github.com', ''),
    );
    const reposWithTargets = new Set(targets.map((target) => target.repo));
    expect(routes.filter((r) => r.includes('/git/trees/'))).toHaveLength(
      reposWithTargets.size,
    );
    for (const repo of PROOF_REPOS) {
      expect(routes).toContain(
        `/repos/${OWNER}/${repo}/compare/${PINS[repo]}...main`,
      );
    }
    expect(routes).toContain(`/repos/${OWNER}/drop-tracker/pulls/21`);
  });

  it('sends only GET requests with the token as a bearer header', async () => {
    const { requests } = await run();
    expect(requests.length).toBeGreaterThan(0);
    for (const request of requests) {
      expect(request.url.startsWith('https://api.github.com/')).toBe(true);
      expect(request.method).toBe('GET');
      expect(request.headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
      expect(request.headers.get('accept')).toBe(
        request.url.includes('/contents/')
          ? 'application/vnd.github.raw+json'
          : 'application/vnd.github+json',
      );
      expect(request.headers.get('x-github-api-version')).toBe('2022-11-28');
      expect(request.headers.get('user-agent')).not.toBeNull();
    }
  });

  it('names a path that is missing at the pin', async () => {
    const { problems } = await run((route) => {
      if (!route.includes('/drop-tracker/git/trees/')) return undefined;
      const tree = treeFor('drop-tracker');
      tree.tree = tree.tree.filter(
        (entry) => entry.path !== 'infra/root/app.tf',
      );
      return { status: 200, body: tree };
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('drop-tracker');
    expect(problems[0]).toContain('infra/root/app.tf');
    expect(problems[0]).toContain('missing');
  });

  it('names a file link that points at a folder', async () => {
    const { problems } = await run((route) => {
      if (!route.includes('/drop-tracker/git/trees/')) return undefined;
      const tree = treeFor('drop-tracker');
      const entry = tree.tree.find((e) => e.path === 'Dockerfile');
      if (entry) entry.type = 'tree';
      return { status: 200, body: tree };
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('Dockerfile');
    expect(problems[0]).toContain('blob');
  });

  it('names a truncated tree response', async () => {
    const { problems } = await run((route) =>
      route.includes('/portfolio/git/trees/')
        ? { status: 200, body: { truncated: true, tree: [] } }
        : undefined,
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('portfolio');
    expect(problems[0]).toContain('truncated');
  });

  it('names a tree call that is not a 200', async () => {
    const { problems } = await run((route) =>
      route.includes('/drop-tracker/git/trees/')
        ? { status: 404, body: { message: 'Not Found' } }
        : undefined,
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('drop-tracker');
    expect(problems[0]).toContain('404');
  });

  for (const status of ['diverged', 'behind']) {
    it(`names a pin whose compare status is ${status}`, async () => {
      const { problems } = await run((route) =>
        route.includes('/go-automation-runner/compare/')
          ? { status: 200, body: { status } }
          : undefined,
      );
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain('go-automation-runner');
      expect(problems[0]).toContain(status);
    });
  }

  it('compares with the default branch the repository reports, not with main', async () => {
    const { problems, requests } = await run((route) =>
      route === `/repos/${OWNER}/portfolio`
        ? { status: 200, body: { default_branch: 'trunk' } }
        : undefined,
    );
    expect(problems).toEqual([]);
    const routes = requests.map((r) =>
      r.url.replace('https://api.github.com', ''),
    );
    expect(routes).toContain(
      `/repos/${OWNER}/portfolio/compare/${PINS.portfolio}...trunk`,
    );
    expect(routes).not.toContain(
      `/repos/${OWNER}/portfolio/compare/${PINS.portfolio}...main`,
    );
  });

  it('names a repository lookup that is not a 200, and skips its compare', async () => {
    const { problems, requests } = await run((route) =>
      route === `/repos/${OWNER}/go-automation-runner`
        ? { status: 404, body: { message: 'Not Found' } }
        : undefined,
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('go-automation-runner');
    expect(problems[0]).toContain('404');
    expect(
      requests.some((r) => r.url.includes('/go-automation-runner/compare/')),
    ).toBe(false);
  });

  it('names a compare call that is a 404', async () => {
    const { problems } = await run((route) =>
      route.includes('/portfolio/compare/')
        ? { status: 404, body: { message: 'No commit found' } }
        : undefined,
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('portfolio');
    expect(problems[0]).toContain('404');
  });

  it('names a pull request that is not merged', async () => {
    const { problems } = await run((route) =>
      route.includes('/pulls/')
        ? { status: 200, body: { merged: false } }
        : undefined,
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('pull request 21');
    expect(problems[0]).toContain('not merged');
  });

  it('never puts the token in a problem, even when every call fails', async () => {
    const { problems } = await run(() => ({
      status: 401,
      body: { message: `Bad credentials ${TOKEN}` },
    }));
    expect(problems.length).toBeGreaterThan(0);
    for (const problem of problems) expect(problem).not.toContain(TOKEN);
  });

  it('reports a failed request without leaking the token', async () => {
    const failing = (async () => {
      throw new Error(`socket closed for Bearer ${TOKEN}`);
    }) as typeof fetch;
    const problems = await checkProofLinks({
      token: TOKEN,
      fetcher: failing,
      sleep: async () => {},
    });
    expect(problems.length).toBeGreaterThan(0);
    for (const problem of problems) expect(problem).not.toContain(TOKEN);
  });

  it('tries a route again after a 503 and reports nothing when the second reply is healthy', async () => {
    const tree = sequence(isDropTrackerTree, [
      { status: 503, body: { message: 'Service Unavailable' } },
      { status: 200, body: treeFor('drop-tracker') },
    ]);
    const { problems, sleeps } = await run(tree.override);
    expect(problems).toEqual([]);
    expect(tree.state.calls).toBe(2);
    expect(sleeps).toEqual([1000]);
  });

  it('reports a 404 after one request, so a missing target is never hidden', async () => {
    const tree = sequence(isDropTrackerTree, [
      { status: 404, body: { message: 'Not Found' } },
    ]);
    const { problems, sleeps } = await run(tree.override);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('404');
    expect(tree.state.calls).toBe(1);
    expect(sleeps).toEqual([]);
  });

  it('reports a 422 after one request', async () => {
    const tree = sequence(isDropTrackerTree, [
      { status: 422, body: { message: 'Unprocessable' } },
    ]);
    const { problems } = await run(tree.override);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('422');
    expect(tree.state.calls).toBe(1);
  });

  it('gives up after three requests on a 503, waiting 1 s and then 2 s', async () => {
    const tree = sequence(isDropTrackerTree, [
      { status: 503, body: { message: 'Service Unavailable' } },
    ]);
    const { problems, sleeps } = await run(tree.override);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('returned HTTP 503');
    expect(tree.state.calls).toBe(3);
    expect(sleeps).toEqual([1000, 2000]);
  });

  it('tries a 429 again', async () => {
    const tree = sequence(isDropTrackerTree, [
      { status: 429, body: { message: 'Too Many Requests' } },
      { status: 200, body: treeFor('drop-tracker') },
    ]);
    const { problems } = await run(tree.override);
    expect(problems).toEqual([]);
    expect(tree.state.calls).toBe(2);
  });

  it('tries a rate-limited 403 again, and reports a plain 403 after one request', async () => {
    const limited = sequence(isDropTrackerTree, [
      {
        status: 403,
        body: { message: 'API rate limit exceeded' },
        headers: { 'x-ratelimit-remaining': '0' },
      },
      { status: 200, body: treeFor('drop-tracker') },
    ]);
    const first = await run(limited.override);
    expect(first.problems).toEqual([]);
    expect(limited.state.calls).toBe(2);

    const withRetryAfter = sequence(isDropTrackerTree, [
      {
        status: 403,
        body: { message: 'secondary rate limit' },
        headers: { 'retry-after': '1' },
      },
      { status: 200, body: treeFor('drop-tracker') },
    ]);
    const second = await run(withRetryAfter.override);
    expect(second.problems).toEqual([]);
    expect(withRetryAfter.state.calls).toBe(2);

    const plain = sequence(isDropTrackerTree, [
      { status: 403, body: { message: 'Forbidden' } },
    ]);
    const third = await run(plain.override);
    expect(third.problems).toHaveLength(1);
    expect(third.problems[0]).toContain('403');
    expect(plain.state.calls).toBe(1);
  });

  it('puts an abort signal on every request', async () => {
    const { requests } = await run();
    expect(requests.length).toBeGreaterThan(0);
    for (const request of requests) {
      expect(request.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it('aborts a request that hangs, tries it three times and then reports it', async () => {
    const { fetcher: healthy } = fakeFetcher();
    let hung = 0;
    const fetcher = ((input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).includes('/drop-tracker/git/trees/')) {
        return healthy(input, init);
      }
      hung += 1;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new Error(`timed out for Bearer ${TOKEN}`));
        });
      });
    }) as typeof fetch;
    const problems = await checkProofLinks({
      token: TOKEN,
      fetcher,
      sleep: async () => {},
      timeoutMs: 5,
    });
    expect(hung).toBe(3);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(
      'the request failed before a response arrived',
    );
    expect(problems[0]).not.toContain(TOKEN);
  });

  it('keeps each run separate: two runs at once report their own problems', async () => {
    const broken = run((route) =>
      route.includes('/pulls/')
        ? { status: 200, body: { merged: false } }
        : undefined,
    );
    const healthy = run();
    const [a, b] = await Promise.all([broken, healthy]);
    expect(a.problems).toHaveLength(1);
    expect(b.problems).toEqual([]);
  });

  it('never puts the token in a problem after retries either', async () => {
    const { problems } = await run(() => ({
      status: 503,
      body: { message: `unavailable ${TOKEN}` },
    }));
    expect(problems.length).toBeGreaterThan(0);
    for (const problem of problems) expect(problem).not.toContain(TOKEN);
  });

  it('asks for the workflow once, at the pin, as raw text', async () => {
    const { requests } = await run();
    const asked = requests.filter((r) => r.url.includes('/contents/'));
    expect(asked).toHaveLength(1);
    expect(asked[0].url).toBe(`https://api.github.com${WORKFLOW_ROUTE}`);
    expect(asked[0].headers.get('accept')).toBe(
      'application/vnd.github.raw+json',
    );
  });

  it('reports a workflow whose jobs have drifted from the graph, naming the job', async () => {
    const { problems } = await run((route) =>
      route === WORKFLOW_ROUTE
        ? {
            status: 200,
            body: undefined,
            text: workflowAtPin.replace(
              'needs: [test, frontend-test]',
              'needs: [test]',
            ),
          }
        : undefined,
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('coverage-comment');
    expect(problems[0]).toContain('needs');
  });

  it('reports a workflow that is not YAML', async () => {
    const { problems } = await run((route) =>
      route === WORKFLOW_ROUTE
        ? { status: 200, body: undefined, text: 'jobs: [unclosed\n  a: }{' }
        : undefined,
    );
    // The text is also not the excerpt, so the excerpt check reports too.
    expect(problems.length).toBeGreaterThanOrEqual(1);
    expect(problems[0]).toContain('full-pipeline.yml');
    expect(problems[0]).toContain('YAML');
  });

  it('reports a 404 on the workflow file after one request, without a retry', async () => {
    const workflow = sequence(
      (route) => route === WORKFLOW_ROUTE,
      [{ status: 404, body: undefined, text: 'Not Found' }],
    );
    const { problems, sleeps } = await run(workflow.override);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('full-pipeline.yml');
    expect(problems[0]).toContain('404');
    expect(workflow.state.calls).toBe(1);
    expect(sleeps).toEqual([]);
  });

  it('tries the workflow file again after a 503', async () => {
    const workflow = sequence(
      (route) => route === WORKFLOW_ROUTE,
      [
        { status: 503, body: undefined, text: 'unavailable' },
        { status: 200, body: undefined, text: workflowAtPin },
      ],
    );
    const { problems } = await run(workflow.override);
    expect(problems).toEqual([]);
    expect(workflow.state.calls).toBe(2);
  });

  it('never puts the token in a workflow problem', async () => {
    for (const reply of [
      { status: 401, body: undefined, text: `Bad credentials ${TOKEN}` },
      { status: 200, body: undefined, text: `jobs: ${TOKEN}` },
    ] satisfies Reply[]) {
      const { problems } = await run((route) =>
        route === WORKFLOW_ROUTE ? reply : undefined,
      );
      expect(problems.length).toBeGreaterThan(0);
      for (const problem of problems) expect(problem).not.toContain(TOKEN);
    }
  });

  it('throws before any request when the token is missing', async () => {
    const { fetcher, requests } = fakeFetcher();
    await expect(checkProofLinks({ token: '', fetcher })).rejects.toThrow(
      /GITHUB_TOKEN/,
    );
    expect(requests).toHaveLength(0);
  });
});

describe('checkExcerpt', () => {
  it('passes when every stored line is the file line at the start line', () => {
    expect(checkExcerpt('deployGuard', guard, workflowAtPin)).toEqual([]);
  });

  it('fails on one changed character, naming the path, the start line and the line', () => {
    const changed = guard.lines.map((line, index) =>
      index === 3 ? line.replace('CHANGES', 'CHANGED') : line,
    );
    const problems = checkExcerpt(
      'deployGuard',
      guard,
      workflowWithExcerpt(guard.startLine, changed),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('.github/workflows/full-pipeline.yml');
    expect(problems[0]).toContain(`start line ${guard.startLine}`);
    expect(problems[0]).toContain(
      `first differing line ${guard.startLine + 3}`,
    );
  });

  it('fails when the excerpt moved down one line in the file', () => {
    const problems = checkExcerpt(
      'deployGuard',
      guard,
      workflowWithExcerpt(guard.startLine + 1),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`first differing line ${guard.startLine}`);
  });

  it('fails when the file ends before the range does', () => {
    const short = workflowAtPin
      .split('\n')
      .slice(0, guard.startLine + 2)
      .join('\n');
    const problems = checkExcerpt('deployGuard', guard, short);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('ends before line');
    expect(problems[0]).toContain(
      `first differing line ${guard.startLine + 3}`,
    );
  });

  it('gives equal lists when run twice on the same text', () => {
    const drifted = workflowWithExcerpt(guard.startLine + 1);
    expect(checkExcerpt('deployGuard', guard, drifted)).toEqual(
      checkExcerpt('deployGuard', guard, drifted),
    );
    expect(checkExcerpt('deployGuard', guard, workflowAtPin)).toEqual(
      checkExcerpt('deployGuard', guard, workflowAtPin),
    );
  });

  it('reads the same text as the job-graph check in one full run', async () => {
    const { problems, requests } = await run();
    expect(problems).toEqual([]);
    const asked = requests.filter((r) => r.url.includes('/contents/'));
    expect(asked).toHaveLength(1);
  });

  it('reports a drifted excerpt line from the one fetched workflow, with no other problem', async () => {
    const { problems, requests } = await run((route) =>
      route === WORKFLOW_ROUTE
        ? {
            status: 200,
            body: undefined,
            text: workflowAtPin.replace('set -euo pipefail', 'set -eu'),
          }
        : undefined,
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('excerpt deployGuard');
    expect(problems[0]).toContain(
      `first differing line ${guard.startLine + 2}`,
    );
    expect(requests.filter((r) => r.url.includes('/contents/'))).toHaveLength(
      1,
    );
  });
});

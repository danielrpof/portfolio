// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { checkProofLinks } from '../scripts/check-proof-links.mts';
import {
  OWNER,
  PINS,
  proofTargets,
  PROOF_REPOS,
  type ProofTarget,
} from '../src/lib/proof-links.ts';

const TOKEN = 'ghp_synthetic-token-value-1234567890';

type Reply = { status: number; body: unknown };
type Request = { url: string; method?: string; headers: Headers };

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
    });
    const route = url.replace('https://api.github.com', '');
    const replaced = override?.(route);
    const reply = replaced ?? defaultReply(route);
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  }) as typeof fetch;
  return { fetcher, requests };
}

function defaultReply(route: string): Reply {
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

async function run(override?: (route: string) => Reply | undefined) {
  const { fetcher, requests } = fakeFetcher(override);
  const problems = await checkProofLinks({ token: TOKEN, fetcher });
  return { problems, requests };
}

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
      expect(request.headers.get('accept')).toBe('application/vnd.github+json');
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
    const problems = await checkProofLinks({ token: TOKEN, fetcher: failing });
    expect(problems.length).toBeGreaterThan(0);
    for (const problem of problems) expect(problem).not.toContain(TOKEN);
  });

  it('throws before any request when the token is missing', async () => {
    const { fetcher, requests } = fakeFetcher();
    await expect(checkProofLinks({ token: '', fetcher })).rejects.toThrow(
      /GITHUB_TOKEN/,
    );
    expect(requests).toHaveLength(0);
  });
});

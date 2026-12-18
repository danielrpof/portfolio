// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  allProofUrls,
  classifyHref,
  hintTarget,
  OWNER,
  PINS,
  proofTargets,
  proofUrl,
  PROOF_REPOS,
  pullRequestUrl,
  repoUrl,
  type HrefClass,
  type ProofRepo,
  type ProofTarget,
} from '../src/lib/proof-links.ts';

const SHA = PINS['drop-tracker'];
const BASE = `https://github.com/${OWNER}/drop-tracker`;

// The product folders a proof link may open, per repo. A target whose first
// path segment is not listed here fails the test.
const PRODUCT_ROOTS: Record<ProofRepo, readonly string[]> = {
  'drop-tracker': [
    'web',
    'cmd',
    'internal',
    'queries',
    'infra',
    'docs',
    '.github',
    'Dockerfile',
    'docker-compose.yml',
  ],
  portfolio: ['src'],
  'go-automation-runner': [],
};

function isAllowedTarget(
  target: ProofTarget,
  allowed: Record<ProofRepo, readonly string[]>,
): boolean {
  const [first = ''] = target.path.split('/');
  return allowed[target.repo].includes(first);
}

describe('proof links', () => {
  const urls = allProofUrls();

  it('builds only pinned file and folder links and the pull request link', () => {
    const classes = new Set<HrefClass>(urls.map(classifyHref));
    expect([...classes].sort()).toEqual(['pinned', 'pull']);
  });

  it('builds enough links that the format check cannot pass on an empty list', () => {
    expect(urls.length).toBeGreaterThanOrEqual(17);
  });

  it('puts the pull request link last and names the pull request', () => {
    expect(urls.at(-1)).toBe(`${BASE}/pull/21`);
    expect(pullRequestUrl()).toBe(`${BASE}/pull/21`);
  });

  it('has no anchor or query in any link', () => {
    for (const url of urls) {
      expect(url).not.toMatch(/[#?]/);
      expect(url.startsWith('https://github.com/')).toBe(true);
    }
  });

  it('classifies the home page of each repo as a repo root', () => {
    for (const repo of PROOF_REPOS) {
      expect(classifyHref(repoUrl(repo))).toBe('repo-root');
      expect(classifyHref(`${repoUrl(repo)}/`)).toBe('repo-root');
    }
  });

  it('pins every repo to a full lowercase commit hash', () => {
    for (const repo of PROOF_REPOS) {
      expect(PINS[repo]).toMatch(/^[0-9a-f]{40}$/);
    }
  });

  it('holds a clean relative path for every target', () => {
    for (const [id, target] of Object.entries(proofTargets)) {
      expect(target.path, id).not.toBe('');
      expect(target.path.startsWith('/'), id).toBe(false);
      expect(target.path.endsWith('/'), id).toBe(false);
    }
  });

  it('builds each link from the pin of its own repo', () => {
    for (const [id, target] of Object.entries(proofTargets)) {
      const expected = `https://github.com/${OWNER}/${target.repo}/${target.kind}/${PINS[target.repo]}/${target.path}`;
      expect(proofUrl(id as keyof typeof proofTargets)).toBe(expected);
    }
  });

  it('maps every repo to a hint key', () => {
    expect(PROOF_REPOS.map(hintTarget)).toEqual([
      'dropTracker',
      'runner',
      'portfolio',
    ]);
  });

  it('classifies the same set of links regardless of order', () => {
    const forward = urls.map((url) => [url, classifyHref(url)] as const);
    const backward = [...urls]
      .reverse()
      .map((url) => [url, classifyHref(url)] as const);
    expect(new Map(backward)).toEqual(new Map(forward));
  });

  it('classifies a repeated link the same way each time', () => {
    const url = proofUrl('githubActions');
    expect(classifyHref(url)).toBe('pinned');
    expect(classifyHref(proofUrl('ciPipeline'))).toBe('pinned');
    expect(classifyHref(url)).toBe(classifyHref(url));
    expect(proofUrl('githubActions')).toBe(proofUrl('ciPipeline'));
  });
});

describe('product allow-list', () => {
  it('keeps every target inside its repo product folders', () => {
    for (const [id, target] of Object.entries(proofTargets)) {
      expect(isAllowedTarget(target, PRODUCT_ROOTS), id).toBe(true);
    }
  });

  it('rejects a target outside the allow-list, so the check is not vacuous', () => {
    const outside: ProofTarget = {
      repo: 'drop-tracker',
      kind: 'blob',
      path: 'scratch/notes.md',
    };
    expect(isAllowedTarget(outside, PRODUCT_ROOTS)).toBe(false);
    expect(
      isAllowedTarget(
        { repo: 'go-automation-runner', kind: 'tree', path: 'cmd/server' },
        PRODUCT_ROOTS,
      ),
    ).toBe(false);
  });
});

describe('classifyHref', () => {
  const violations: Record<string, string> = {
    'a 39-character hash': `${BASE}/blob/${SHA.slice(0, 39)}/web/x.ts`,
    'a 41-character hash': `${BASE}/blob/${SHA}a/web/x.ts`,
    'an uppercase hash': `${BASE}/blob/${SHA.toUpperCase()}/web/x.ts`,
    'a 7-character hash': `${BASE}/blob/${SHA.slice(0, 7)}/web/x.ts`,
    'a hash with no path': `${BASE}/blob/${SHA}`,
    'a tree with no path': `${BASE}/tree/${SHA}`,
    'a line anchor': `${BASE}/blob/${SHA}/web/x.ts#L12`,
    'a query': `${BASE}/blob/${SHA}/web/x.ts?plain=1`,
    'a branch (main)': `${BASE}/blob/main/web/x.ts`,
    'a branch (master)': `${BASE}/tree/master/web`,
    'a tag': `${BASE}/blob/v1.0.0/web/x.ts`,
    'a pull request subpage': `${BASE}/pull/21/files`,
    'a short commit': `${BASE}/commit/abc`,
    'a commit subpage': `${BASE}/commit/${SHA}/extra`,
    'a releases page': `${BASE}/releases/tag/v1`,
    'a repo root with an anchor': `${BASE}#readme`,
    'a repo root with a query': `${BASE}?tab=readme`,
    'a full hash that is not the pin': `${BASE}/blob/${'a'.repeat(40)}/web/x.ts`,
    'plain http': `http://github.com/${OWNER}/drop-tracker/blob/main/x`,
    'plain http at the repo root': `http://github.com/${OWNER}/drop-tracker`,
    'plain http with the pin': `http://github.com/${OWNER}/drop-tracker/blob/${SHA}/web/x.ts`,
    'another letter case': `https://github.com/DanielRpof/Drop-Tracker/blob/main/x`,
    'another letter case with a pull request subpage': `https://github.com/DanielRpof/Drop-Tracker/pull/21/files`,
    'the www host': `https://www.github.com/${OWNER}/drop-tracker/blob/main/x`,
    'raw.githubusercontent.com': `https://raw.githubusercontent.com/${OWNER}/drop-tracker/main/x`,
    'github.dev': `https://github.dev/${OWNER}/drop-tracker/blob/${SHA}/web/x.ts`,
    'codeload.github.com': `https://codeload.github.com/${OWNER}/drop-tracker/zip/main`,
    'api.github.com': `https://api.github.com/repos/${OWNER}/drop-tracker/contents/x`,
    'the .git suffix at the repo root': `https://github.com/${OWNER}/drop-tracker.git`,
    'the .git suffix with a branch': `https://github.com/${OWNER}/drop-tracker.git/blob/main/x`,
    'the .git suffix with the pin': `https://github.com/${OWNER}/drop-tracker.git/blob/${SHA}/web/x.ts`,
  };

  for (const [name, href] of Object.entries(violations)) {
    it(`flags ${name} as a violation`, () => {
      expect(classifyHref(href)).toBe('violation');
    });
  }

  const outside: Record<string, string> = {
    'the profile page': `https://github.com/${OWNER}`,
    'the profile page with a slash': `https://github.com/${OWNER}/`,
    'another account': 'https://github.com/other/drop-tracker',
    'an unlisted repo': `https://github.com/${OWNER}/dotfiles/blob/main/x`,
    'plain http to another account': 'http://github.com/other/drop-tracker',
    'raw.githubusercontent.com for another account':
      'https://raw.githubusercontent.com/other/drop-tracker/main/x',
    'api.github.com for an unlisted repo': `https://api.github.com/repos/${OWNER}/dotfiles`,
    'another host': `https://example.com/${OWNER}/drop-tracker`,
    'an empty string': '',
    'a lone hash': '#',
    'a relative path': '/en',
    'text that is not a url': 'not a url',
  };

  for (const [name, href] of Object.entries(outside)) {
    it(`treats ${name} as outside`, () => {
      expect(classifyHref(href)).toBe('outside');
    });
  }

  it('accepts a full commit link and a pull request link', () => {
    expect(classifyHref(`${BASE}/commit/${SHA}`)).toBe('commit');
    expect(classifyHref(`${BASE}/pull/21`)).toBe('pull');
  });

  it('accepts the www host and another letter case when the link is otherwise right', () => {
    expect(
      classifyHref(`https://www.github.com/${OWNER}/drop-tracker/pull/21`),
    ).toBe('pull');
    expect(
      classifyHref(
        `https://github.com/DanielRpof/Drop-Tracker/blob/${SHA}/web/x.ts`,
      ),
    ).toBe('pinned');
  });

  it('accepts a pinned file in each of the three repos', () => {
    for (const repo of PROOF_REPOS) {
      expect(
        classifyHref(
          `https://github.com/${OWNER}/${repo}/blob/${PINS[repo]}/x/y.ts`,
        ),
      ).toBe('pinned');
    }
  });

  it('never throws and gives the same classes when the inputs are shuffled', () => {
    const all = [...Object.values(violations), ...Object.values(outside)];
    const expected = new Map(all.map((href) => [href, classifyHref(href)]));
    const shuffled = [...all.slice(5), ...all.slice(0, 5)].reverse();
    for (const href of shuffled) {
      expect(classifyHref(href)).toBe(expected.get(href));
    }
  });
});

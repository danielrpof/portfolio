// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  auditTargetProblems,
  deployedCommit,
} from '../scripts/check-audit-target.mts';

const read = (path: string) => readFileSync(path, 'utf8');

type Step = {
  name?: string;
  id?: string;
  uses?: string;
  run?: string;
  env?: Record<string, string>;
  with?: Record<string, unknown>;
};
type Workflow = {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  jobs: Record<string, { env?: Record<string, string>; steps: Step[] }>;
};

const WORKFLOW = '.github/workflows/production-audit.yml';
const workflowText = () => read(WORKFLOW);
const workflow = () => parse(workflowText()) as Workflow;
const steps = () => Object.values(workflow().jobs).flatMap((job) => job.steps);
const indexOfRun = (needle: string) =>
  steps().findIndex((step) => step.run?.includes(needle));

describe('the production audit workflow', () => {
  it('runs on demand only, with a read-only token', () => {
    const text = workflowText();
    expect(Object.keys(workflow().on)).toEqual(['workflow_dispatch']);
    expect(text).not.toContain('schedule');
    expect(text).not.toContain('pull_request');
    expect(workflow().permissions).toEqual({ contents: 'read' });
    for (const step of steps().filter((s) => s.uses?.includes('checkout'))) {
      expect(step.with?.['persist-credentials']).toBe(false);
    }
  });

  it('pins every action to a commit', () => {
    const uses = workflowText().match(/uses:\s*\S+/g) ?? [];
    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) expect(line).toMatch(/@[0-9a-f]{40}$/);
  });

  it('holds no secret', () => {
    expect(workflowText()).not.toMatch(/\bsecrets\b/);
  });

  it('hands the base URL input to the guard only through env, never to a run line', () => {
    for (const step of steps()) {
      expect(step.run ?? '').not.toMatch(/\$\{\{\s*(github\.event\.)?inputs\./);
    }
    const guard = steps()[indexOfRun('check-audit-target.mts')];
    expect(guard.env?.AUDIT_BASE_URL).toBe('${{ inputs.base_url }}');
  });

  it('expects the commit the run was dispatched from', () => {
    for (const job of Object.values(workflow().jobs)) {
      expect(job.env?.AUDIT_EXPECTED_SHA).toBe('${{ github.sha }}');
    }
  });

  it('checks the target before Lighthouse, and Lighthouse before the browser audit', () => {
    const guard = indexOfRun('check-audit-target.mts');
    const lighthouse = indexOfRun('lhci autorun');
    const browser = indexOfRun('-c playwright.audit.config.ts');
    expect(guard).toBeGreaterThanOrEqual(0);
    expect(lighthouse).toBeGreaterThan(guard);
    expect(browser).toBeGreaterThan(lighthouse);
  });

  it('runs only the audit config, never another Playwright config', () => {
    const playwrightRuns = steps().filter((step) =>
      step.run?.includes('playwright test'),
    );
    expect(playwrightRuns).toHaveLength(1);
    expect(playwrightRuns[0].run).toContain('-c playwright.audit.config.ts');
  });

  it('is not part of the pull request checks', () => {
    expect(read('.github/workflows/ci.yml').toLowerCase()).not.toContain(
      'audit',
    );
  });
});

describe('the audit config and spec', () => {
  const config = read('playwright.audit.config.ts');
  const spec = read('e2e/production.audit.ts');

  it('collects only audit files, one at a time, and starts no server', () => {
    expect(config).toContain("testMatch: '**/*.audit.ts'");
    expect(config).toContain('retries: 0');
    expect(config).toContain('workers: 1');
    expect(config).not.toMatch(/webServer/);
  });

  it('never imports a contact helper or fills a field', () => {
    expect(spec).not.toMatch(/contact-helpers/);
    expect(spec).not.toContain('.fill(');
  });
});

describe('auditTargetProblems', () => {
  it('accepts an https URL on a real host', () => {
    expect(auditTargetProblems('https://example.test')).toEqual([]);
    expect(auditTargetProblems('https://example.test/')).toEqual([]);
  });

  it('names https for a plain http URL', () => {
    const problems = auditTargetProblems('http://example.test');
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/https/);
  });

  it.each([
    'https://localhost:3000',
    'https://127.0.0.1',
    'https://[::1]',
    'https://app.localhost',
    'https://192.168.1.20',
  ])('names a local host for %s', (url) => {
    const problems = auditTargetProblems(url);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/local/i);
  });

  it('names the vercel.app host', () => {
    const problems = auditTargetProblems(
      'https://portfolio-example.vercel.app',
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/vercel\.app/);
  });

  it('names an invalid URL', () => {
    const problems = auditTargetProblems('not a url');
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/not a valid URL/i);
  });

  it('does not take a host that only contains vercel.app for one', () => {
    expect(auditTargetProblems('https://vercel.app.example.test')).toEqual([]);
  });
});

describe('deployedCommit', () => {
  const REPO = 'https://github.com/example/repo';
  const SHA = '0123456789abcdef0123456789abcdef01234567';
  const OTHER = 'fedcba9876543210fedcba9876543210fedcba98';
  const link = (repo: string, sha: string) =>
    `<footer><a href="${repo}/commit/${sha}"><code>${sha.slice(0, 7)}</code></a></footer>`;

  it('returns the 40-character SHA of the commit link', () => {
    expect(deployedCommit(`<body>${link(REPO, SHA)}</body>`, REPO)).toBe(SHA);
  });

  it('returns the first matching link', () => {
    expect(deployedCommit(link(REPO, SHA) + link(REPO, OTHER), REPO)).toBe(SHA);
  });

  it('returns null when the page has no commit link', () => {
    expect(deployedCommit('<footer><p>Built locally</p></footer>', REPO)).toBe(
      null,
    );
  });

  it('returns null for a 7-character SHA', () => {
    expect(deployedCommit(link(REPO, SHA.slice(0, 7)), REPO)).toBe(null);
  });

  it('returns null for a commit link to another repository', () => {
    expect(
      deployedCommit(link('https://github.com/someone/else', SHA), REPO),
    ).toBe(null);
  });

  it('does not read a repository whose address only starts like the real one', () => {
    expect(deployedCommit(link(`${REPO}-fork`, SHA), REPO)).toBe(null);
  });
});

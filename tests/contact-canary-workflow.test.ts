// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');

const workflow = read('.github/workflows/contact-canary.yml');
const config = read('playwright.canary.config.ts');
const ci = read('.github/workflows/ci.yml');

describe('the weekly contact canary', () => {
  it('runs on a Monday schedule and on demand, with a read-only token', () => {
    expect(workflow).toContain("cron: '23 7 * * 1'");
    expect(workflow).toContain('workflow_dispatch:');
    expect(workflow).toContain('contents: read');
    expect(workflow).toContain('persist-credentials: false');
  });

  it('runs only its own Playwright config', () => {
    expect(workflow).toContain('-c playwright.canary.config.ts');
  });

  it('never runs on a pull request and holds no secret or target override', () => {
    expect(workflow).not.toContain('pull_request');
    expect(workflow).not.toMatch(/\bsecrets\b/);
    expect(workflow).not.toContain('CANARY_BASE_URL');
    expect(workflow).not.toContain('CONTACT_SENDER');
  });

  it('pins every action to a commit', () => {
    const uses = workflow.match(/uses:\s*\S+/g) ?? [];
    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) expect(line).toMatch(/@[0-9a-f]{40}$/);
  });

  it('has a config with no retries that reads the site URL and collects only canary files', () => {
    expect(config).toContain('retries: 0');
    expect(config).toContain('.canary.ts');
    expect(config).toContain('siteConfig.siteUrl');
  });

  it('is not part of the pull request checks', () => {
    expect(ci.toLowerCase()).not.toContain('canary');
  });
});

// Guards a production audit before it spends time on Lighthouse.
//
// It stops the run in two cases. The base URL (AUDIT_BASE_URL, or the site URL
// in the site config when that is empty) must be an https address on a real
// host: not localhost, not a private address and not a *.vercel.app preview
// address. And, when AUDIT_EXPECTED_SHA is set, the footer of the live /en page
// must link that exact commit, so a run can only succeed on the deploy of the
// commit it was started from. A deploy that is still the previous commit stops
// here; wait for the new one and run it again.
//
// When GITHUB_ENV names a file, the resolved base URL is appended to it as
// AUDIT_BASE_URL and LHCI_BASE_URL for the steps that follow. Run it by hand
// with
//   AUDIT_BASE_URL=https://example.test node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/check-audit-target.mts
//
// Problems name the address and the commits; nothing secret is read.

import { appendFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { siteConfig } from '../src/lib/site-config.ts';

const SHA_PATTERN = /^[0-9a-f]{40}$/;

function isLocalHost(host: string): boolean {
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host === '[::1]' || host === '[::]') return true;
  const octets = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!octets) return false;
  const [first, second] = [Number(octets[1]), Number(octets[2])];
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 192 && second === 168) ||
    (first === 172 && second >= 16 && second <= 31)
  );
}

export function auditTargetProblems(url: string): string[] {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return [`The audit base URL "${url}" is not a valid URL.`];
  }

  const problems: string[] = [];
  if (parsed.protocol !== 'https:') {
    problems.push(
      `The audit base URL must use https, not ${parsed.protocol.replace(':', '')}.`,
    );
  }
  const host = parsed.hostname.toLowerCase();
  if (isLocalHost(host)) {
    problems.push(
      `The audit base URL ${host} is a local host. The audit runs against the live site only.`,
    );
  }
  if (host === 'vercel.app' || host.endsWith('.vercel.app')) {
    problems.push(
      `The audit base URL ${host} is a vercel.app address. Audit the production domain instead.`,
    );
  }
  return problems;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// The 40-character SHA of the first link to a commit of this repository, or
// null when the page has none (a local footer) or the link is short or points
// at another repository.
export function deployedCommit(html: string, repoUrl: string): string | null {
  const link = new RegExp(
    `href="${escapeRegExp(repoUrl)}/commit/([0-9a-f]{40})"`,
  );
  return html.match(link)?.[1] ?? null;
}

async function main(): Promise<void> {
  const requested = process.env.AUDIT_BASE_URL || siteConfig.siteUrl;
  const problems = auditTargetProblems(requested);
  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);
    process.exitCode = 1;
    return;
  }

  // The parsed form carries no line break, so it is safe to write to the
  // environment file.
  const base = new URL(requested).href.replace(/\/$/, '');
  console.log(`Audit target: ${base}`);

  const githubEnv = process.env.GITHUB_ENV;
  if (githubEnv) {
    appendFileSync(
      githubEnv,
      `AUDIT_BASE_URL=${base}\nLHCI_BASE_URL=${base}\n`,
    );
  }

  const expected = process.env.AUDIT_EXPECTED_SHA;
  if (!expected) {
    console.log(
      'AUDIT_EXPECTED_SHA is not set, so the deployed commit is not checked.',
    );
    return;
  }
  if (!SHA_PATTERN.test(expected)) {
    console.error(
      'AUDIT_EXPECTED_SHA must be the 40-character commit SHA the run audits.',
    );
    process.exitCode = 1;
    return;
  }

  let served: string | null;
  try {
    const response = await fetch(`${base}/en`, { cache: 'no-store' });
    served = deployedCommit(await response.text(), siteConfig.repoUrl);
  } catch (error) {
    console.error(
      `Could not read ${base}/en to find the deployed commit: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
    return;
  }

  if (served !== expected) {
    console.error(
      `${base}/en links ${served ?? 'no commit'} but this run audits ${expected}. Wait until the deploy of ${expected} is live, then dispatch the audit again.`,
    );
    process.exitCode = 1;
    return;
  }
  console.log(`Deployed commit: ${served}`);
}

// True only when this file is the script node was started with. Both sides are
// resolved to their real, case-normalised paths, so a symlinked checkout still
// counts and an import from a test does not run the check.
function isEntryPoint(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return (
      realpathSync.native(entry) ===
      realpathSync.native(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  await main();
}

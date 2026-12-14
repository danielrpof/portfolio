// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { run } from '../scripts/check-contact-env.mts';

const KEY = 're_made_up_key_value';
const RECIPIENT = 'made-up-recipient@example.test';

const SCRIPTS_DIR = path.resolve(import.meta.dirname, '..', 'scripts');
const SCRIPT = path.join(SCRIPTS_DIR, 'check-contact-env.mts');
const SENDER_LINE =
  'Contact form: CONTACT_SENDER=test turns on the test sender, so it must not be set in the Vercel Production environment.';

// The way `pnpm build` starts the check: a child process, with the script path
// as the only argument. The environment is built from nothing but what the
// process needs to start, so nothing from the machine running the tests leaks
// into the answer.
function runScript(
  env: Record<string, string>,
  script: string = SCRIPT,
): { status: number | null; stderr: string; stdout: string } {
  const base: Record<string, string> = {};
  for (const name of ['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP']) {
    const value = process.env[name];
    if (value !== undefined) base[name] = value;
  }
  const result = spawnSync(
    process.execPath,
    ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', script],
    { env: { ...base, ...env } as NodeJS.ProcessEnv, encoding: 'utf8' },
  );
  if (result.error) throw result.error;
  return {
    status: result.status,
    stderr: result.stderr,
    stdout: result.stdout,
  };
}

const scratch: string[] = [];
afterAll(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true });
});

describe('check-contact-env as a script', () => {
  it('exits 1 and names the sender flag for a production build with the test sender', () => {
    const { status, stderr } = runScript({
      VERCEL_ENV: 'production',
      CONTACT_SENDER: 'test',
    });
    expect(status).toBe(1);
    expect(stderr).toContain(SENDER_LINE);
  });

  it('exits 0 and prints nothing for a clean environment', () => {
    expect(runScript({})).toEqual({ status: 0, stderr: '', stdout: '' });
  });

  it('exits 0 and prints nothing for a preview with the test sender', () => {
    expect(
      runScript({ VERCEL_ENV: 'preview', CONTACT_SENDER: 'test' }),
    ).toEqual({ status: 0, stderr: '', stdout: '' });
  });

  it('still runs when it is reached through a symbolic link', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'check-env-'));
    scratch.push(dir);
    const link = path.join(dir, 'linked-scripts');
    // A junction needs no special rights on Windows and is a plain symbolic
    // link elsewhere.
    symlinkSync(SCRIPTS_DIR, link, 'junction');

    const { status, stderr } = runScript(
      { VERCEL_ENV: 'production', CONTACT_SENDER: 'test' },
      path.join(link, 'check-contact-env.mts'),
    );
    expect(status).toBe(1);
    expect(stderr).toContain(SENDER_LINE);
  });
});

describe('check-contact-env run()', () => {
  it('reports nothing for an empty environment', () => {
    expect(run({}, false)).toEqual({ lines: [], exitCode: 0 });
  });

  it('names both variables for a launched production build without them', () => {
    const { lines, exitCode } = run({ VERCEL_ENV: 'production' }, true);
    expect(lines).toEqual([
      'Contact form: RESEND_API_KEY and CONTACT_TO_EMAIL must be set in the Vercel Production environment before a launched build.',
    ]);
    expect(exitCode).toBe(1);
  });

  it('stops a production build with the test sender on, launched or not, without echoing any value', () => {
    const { lines, exitCode } = run(
      {
        VERCEL_ENV: 'production',
        CONTACT_SENDER: 'test',
        RESEND_API_KEY: KEY,
        CONTACT_TO_EMAIL: RECIPIENT,
      },
      false,
    );
    expect(lines).toEqual([
      'Contact form: CONTACT_SENDER=test turns on the test sender, so it must not be set in the Vercel Production environment.',
    ]);
    expect(exitCode).toBe(1);
    for (const line of lines) {
      expect(line).not.toContain(KEY);
      expect(line).not.toContain(RECIPIENT);
    }
  });

  it('gives both lines for a launched production build with the flag and no keys', () => {
    const { lines, exitCode } = run(
      { VERCEL_ENV: 'production', CONTACT_SENDER: 'test' },
      true,
    );
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('RESEND_API_KEY and CONTACT_TO_EMAIL');
    expect(lines[1]).toContain('CONTACT_SENDER=test');
    expect(exitCode).toBe(1);
  });

  it('lets previews and local builds use the test sender', () => {
    expect(
      run({ VERCEL_ENV: 'preview', CONTACT_SENDER: 'test' }, true),
    ).toEqual({ lines: [], exitCode: 0 });
    expect(run({ CONTACT_SENDER: 'test' }, true)).toEqual({
      lines: [],
      exitCode: 0,
    });
  });
});

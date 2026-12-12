// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CONTACT_ENV_NAMES, contactEnvProblems } from './contact-env';

const none = {};
const both = {
  RESEND_API_KEY: 're_made_up',
  CONTACT_TO_EMAIL: 'me@example.test',
};

describe('contactEnvProblems', () => {
  it('names both variables, in order, for a launched production build without them', () => {
    expect(
      contactEnvProblems({ kind: 'production', launched: true, env: none }),
    ).toEqual(['RESEND_API_KEY', 'CONTACT_TO_EMAIL']);
  });

  it('names only the one that is missing', () => {
    expect(
      contactEnvProblems({
        kind: 'production',
        launched: true,
        env: { RESEND_API_KEY: 're_made_up' },
      }),
    ).toEqual(['CONTACT_TO_EMAIL']);
  });

  it('counts a whitespace-only value as missing', () => {
    expect(
      contactEnvProblems({
        kind: 'production',
        launched: true,
        env: { RESEND_API_KEY: '   ', CONTACT_TO_EMAIL: '\t\n' },
      }),
    ).toEqual(['RESEND_API_KEY', 'CONTACT_TO_EMAIL']);
  });

  it('reports nothing when both are set', () => {
    expect(
      contactEnvProblems({ kind: 'production', launched: true, env: both }),
    ).toEqual([]);
  });

  it('reports nothing for a preview, even when launched and both are missing', () => {
    expect(
      contactEnvProblems({ kind: 'preview', launched: true, env: none }),
    ).toEqual([]);
  });

  it('reports nothing for a local build', () => {
    expect(
      contactEnvProblems({ kind: 'local', launched: true, env: none }),
    ).toEqual([]);
  });

  it('reports nothing for production while the site is not launched', () => {
    expect(
      contactEnvProblems({ kind: 'production', launched: false, env: none }),
    ).toEqual([]);
  });

  it('never returns a value, only the listed names', () => {
    const problems = contactEnvProblems({
      kind: 'production',
      launched: true,
      env: { RESEND_API_KEY: ' ', CONTACT_TO_EMAIL: '' },
    });
    for (const problem of problems) {
      expect(CONTACT_ENV_NAMES).toContain(problem);
    }
  });
});

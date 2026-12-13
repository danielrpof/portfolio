// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  CONTACT_ENV_NAMES,
  contactEnvProblems,
  contactLaunchBlockers,
  contactSenderProblems,
} from './contact-env';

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

describe('contactSenderProblems', () => {
  it('names the flag for a production build with the test sender switched on', () => {
    expect(
      contactSenderProblems({
        kind: 'production',
        env: { CONTACT_SENDER: 'test' },
      }),
    ).toEqual(['CONTACT_SENDER']);
  });

  it('only counts the exact value the sender honours', () => {
    for (const value of ['TEST', '', ' test']) {
      expect(
        contactSenderProblems({
          kind: 'production',
          env: { CONTACT_SENDER: value },
        }),
      ).toEqual([]);
    }
  });

  it('reports nothing for a production build without the flag', () => {
    expect(contactSenderProblems({ kind: 'production', env: none })).toEqual(
      [],
    );
  });

  it('reports nothing for a preview or local build with the flag', () => {
    for (const kind of ['preview', 'local'] as const) {
      expect(
        contactSenderProblems({ kind, env: { CONTACT_SENDER: 'test' } }),
      ).toEqual([]);
    }
  });
});

describe('contactLaunchBlockers', () => {
  it('has nothing to report when the verified address is the sender and is not shared', () => {
    expect(
      contactLaunchBlockers({
        verified: 'hello@example.dev',
        sender: 'hello@example.dev',
      }),
    ).toEqual([]);
  });

  it('blocks launch while nothing is verified', () => {
    const blockers = contactLaunchBlockers({
      verified: null,
      sender: 'hello@example.dev',
    });
    expect(blockers).toHaveLength(1);
    expect(blockers[0]).toContain('none');
    expect(blockers[0]).toContain('hello@example.dev');
  });

  it('blocks launch when the verified address is not the one the code sends from', () => {
    const blockers = contactLaunchBlockers({
      verified: 'old@example.dev',
      sender: 'hello@example.dev',
    });
    expect(blockers).toHaveLength(1);
    expect(blockers[0]).toContain('old@example.dev');
    expect(blockers[0]).toContain('hello@example.dev');
  });

  it('blocks launch while the sender is the shared test address, even when verified', () => {
    const blockers = contactLaunchBlockers({
      verified: 'onboarding@resend.dev',
      sender: 'onboarding@resend.dev',
    });
    expect(blockers).toHaveLength(1);
    expect(blockers[0]).toContain('shared test address');
  });

  it('gives both blockers for an unverified shared sender', () => {
    expect(
      contactLaunchBlockers({
        verified: null,
        sender: 'onboarding@resend.dev',
      }),
    ).toHaveLength(2);
  });
});

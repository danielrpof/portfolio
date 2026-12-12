// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  footerMessageKey,
  getDeployInfo,
  getDeploymentKind,
} from './deploy-info';

const REPO = 'https://github.com/example/repo';
const SHA = '0123456789abcdef0123456789abcdef01234567';

describe('getDeploymentKind', () => {
  it.each(['production', 'preview'] as const)('maps %s to itself', (kind) => {
    expect(getDeploymentKind({ VERCEL_ENV: kind })).toBe(kind);
  });

  it.each(['development', 'staging', '', 'Production', undefined])(
    'maps VERCEL_ENV %j to local',
    (value) => {
      expect(getDeploymentKind({ VERCEL_ENV: value })).toBe('local');
    },
  );

  it('maps an empty environment to local', () => {
    expect(getDeploymentKind({})).toBe('local');
  });

  it('ignores the commit and the Node build mode', () => {
    expect(
      getDeploymentKind({ VERCEL_GIT_COMMIT_SHA: SHA, NODE_ENV: 'production' }),
    ).toBe('local');
  });

  it('keeps production without a commit sha while the footer reads local', () => {
    const env = { VERCEL_ENV: 'production' };
    expect(getDeploymentKind(env)).toBe('production');
    expect(getDeployInfo(env, REPO)).toEqual({ kind: 'local' });
  });
});

describe('getDeployInfo', () => {
  it.each(['production', 'preview'] as const)(
    'returns the %s kind with a short sha and commit url',
    (kind) => {
      expect(
        getDeployInfo({ VERCEL_ENV: kind, VERCEL_GIT_COMMIT_SHA: SHA }, REPO),
      ).toEqual({
        kind,
        shortSha: '0123456',
        commitUrl: `${REPO}/commit/${SHA}`,
      });
    },
  );

  it.each(['development', 'staging', '', undefined])(
    'returns local for VERCEL_ENV %j',
    (value) => {
      expect(
        getDeployInfo({ VERCEL_ENV: value, VERCEL_GIT_COMMIT_SHA: SHA }, REPO),
      ).toEqual({ kind: 'local' });
    },
  );

  it('returns local when there is no VERCEL_ENV at all', () => {
    expect(getDeployInfo({}, REPO)).toEqual({ kind: 'local' });
  });

  it.each(['production', 'preview'])(
    'returns local for %s without a verifiable commit',
    (kind) => {
      for (const sha of [
        undefined,
        '',
        'abc123',
        'g'.repeat(40),
        `${SHA}0`,
        'not a sha',
      ]) {
        expect(
          getDeployInfo({ VERCEL_ENV: kind, VERCEL_GIT_COMMIT_SHA: sha }, REPO),
          `sha ${sha}`,
        ).toEqual({
          kind: 'local',
        });
      }
    },
  );

  it('accepts a 7-character sha', () => {
    expect(
      getDeployInfo(
        { VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_SHA: 'abcdef0' },
        REPO,
      ),
    ).toEqual({
      kind: 'preview',
      shortSha: 'abcdef0',
      commitUrl: `${REPO}/commit/abcdef0`,
    });
  });
});

describe('footerMessageKey', () => {
  it('maps every deployment kind to its own key', () => {
    expect(footerMessageKey({ kind: 'local' })).toBe('local');
    expect(
      footerMessageKey(
        getDeployInfo(
          { VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_SHA: SHA },
          REPO,
        ),
      ),
    ).toBe('preview');
    expect(
      footerMessageKey(
        getDeployInfo(
          { VERCEL_ENV: 'production', VERCEL_GIT_COMMIT_SHA: SHA },
          REPO,
        ),
      ),
    ).toBe('production');
  });

  it('returns the production key only for a production deployment', () => {
    const kinds = [
      getDeployInfo({}, REPO),
      getDeployInfo(
        { VERCEL_ENV: 'development', VERCEL_GIT_COMMIT_SHA: SHA },
        REPO,
      ),
      getDeployInfo(
        { VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_SHA: SHA },
        REPO,
      ),
      getDeployInfo({ VERCEL_ENV: 'production' }, REPO),
    ];
    for (const info of kinds)
      expect(footerMessageKey(info)).not.toBe('production');
  });
});

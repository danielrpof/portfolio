export type DeployKind = 'production' | 'preview' | 'local';

// A commit is only claimed when there is one to link to; anything else is local.
export type DeployInfo =
  | { kind: 'local' }
  | { kind: 'production' | 'preview'; shortSha: string; commitUrl: string };

const SHA_PATTERN = /^[0-9a-f]{7,40}$/i;

// The kind decides the footer's pipeline claim, so it must not depend on the
// commit: a production deployment without a verifiable SHA is still production.
// It also never comes from the Node build mode, because CI's production build
// without any Vercel variables is a local deployment.
export function getDeploymentKind(
  env: Readonly<Record<string, string | undefined>>,
): DeployKind {
  const kind = env.VERCEL_ENV;
  return kind === 'production' || kind === 'preview' ? kind : 'local';
}

// Pure so tests can pass fixtures. The deployment kind decides which pipeline
// claim the footer may make; only a production deployment may claim a pass.
// The footer's commit claim still needs a verifiable SHA to link to.
export function getDeployInfo(
  env: Readonly<Record<string, string | undefined>>,
  repoUrl: string,
): DeployInfo {
  const kind = getDeploymentKind(env);
  const sha = env.VERCEL_GIT_COMMIT_SHA;

  if (kind === 'local' || !sha || !SHA_PATTERN.test(sha)) {
    return { kind: 'local' };
  }
  return {
    kind,
    shortSha: sha.slice(0, 7),
    commitUrl: `${repoUrl}/commit/${sha}`,
  };
}

// One message key per deployment kind, so a preview never reuses the production claim.
export function footerMessageKey<I extends DeployInfo>(
  info: I,
): I['kind'] & DeployKind {
  return info.kind;
}

import type { DeployKind } from './deploy-info';

// The two variables a production send needs. The names are the only thing this
// module ever reports; a value never leaves the environment it was read from.
export const CONTACT_ENV_NAMES = [
  'RESEND_API_KEY',
  'CONTACT_TO_EMAIL',
] as const;

// A launched production build with either variable missing or blank would ship
// a form that can only fail. Anything else (previews, local and CI builds, or a
// site that is not launched yet) has nothing to report.
export function contactEnvProblems({
  kind,
  launched,
  env,
}: {
  kind: DeployKind;
  launched: boolean;
  env: Readonly<Record<string, string | undefined>>;
}): string[] {
  if (kind !== 'production' || !launched) return [];
  return CONTACT_ENV_NAMES.filter((name) => !env[name]?.trim());
}

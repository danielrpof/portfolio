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

// Production must never run the test sender, launched or not: it reports a send
// as done without sending anything. Only the exact value the sender honours
// counts, and only the name is returned.
export function contactSenderProblems({
  kind,
  env,
}: {
  kind: DeployKind;
  env: Readonly<Record<string, string | undefined>>;
}): string[] {
  if (kind !== 'production' || env.CONTACT_SENDER !== 'test') return [];
  return ['CONTACT_SENDER'];
}

// Launch needs a sender that a real delivery was confirmed with, and not
// Resend's shared test address, which only reaches the account owner. The
// verified address lives in the site config; the sender is the one the code
// sends from. This module imports nothing at runtime so the build script can
// load it.
export function contactLaunchBlockers({
  verified,
  sender,
}: {
  verified: string | null;
  sender: string;
}): string[] {
  const blockers: string[] = [];
  if (verified !== sender) {
    blockers.push(
      `The verified sender is ${verified ?? 'none'} but the code sends from ${sender}; confirm a real delivery from ${sender} and record it in the site config.`,
    );
  }
  if (sender.endsWith('@resend.dev')) {
    blockers.push(
      `The site still sends from Resend's shared test address (${sender}); a verified domain sender is needed before launch.`,
    );
  }
  return blockers;
}

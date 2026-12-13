// Proves that no production build can ship a broken or test-only contact form.
//
// It stops the build before `next build` in two cases. When the deployment is a
// production one and the site is launched, RESEND_API_KEY and CONTACT_TO_EMAIL
// must both be set and not blank. And on any production deployment, launched or
// not, CONTACT_SENDER=test must not be set, because the test sender reports a
// send as done without sending anything. In every other case (a preview, a
// local or CI build, or a site that is not launched yet and has no test flag) it
// prints nothing and exits 0.
//
// The deployment kind comes from VERCEL_ENV alone, never from the Node build
// mode. `pnpm build` runs it first; run it by hand with
//   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/check-contact-env.mts
//
// Problems name the variables, never their values.

import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  contactEnvProblems,
  contactSenderProblems,
} from '../src/lib/contact-env.ts';
import { getDeploymentKind } from '../src/lib/deploy-info.ts';
import { siteConfig } from '../src/lib/site-config.ts';

export function run(
  env: Readonly<Record<string, string | undefined>>,
  launched: boolean,
): { lines: string[]; exitCode: 0 | 1 } {
  const kind = getDeploymentKind(env);
  const lines: string[] = [];

  const missing = contactEnvProblems({ kind, launched, env });
  if (missing.length > 0) {
    lines.push(
      `Contact form: ${missing.join(' and ')} must be set in the Vercel Production environment before a launched build.`,
    );
  }

  if (contactSenderProblems({ kind, env }).length > 0) {
    lines.push(
      'Contact form: CONTACT_SENDER=test turns on the test sender, so it must not be set in the Vercel Production environment.',
    );
  }

  return { lines, exitCode: lines.length > 0 ? 1 : 0 };
}

function main(): void {
  const { lines, exitCode } = run(process.env, siteConfig.launched);
  for (const line of lines) console.error(line);
  process.exitCode = exitCode;
}

// True only when this file is the script node was started with. Both sides are
// resolved to their real, case-normalised paths, because node reports the
// module by its real path while argv holds the path as typed. A symlinked
// checkout would otherwise look like "not the entry point" and the check would
// do nothing, with exit code 0.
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
  main();
}

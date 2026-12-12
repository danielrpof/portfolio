// Proves that a launched production build has what the contact form needs.
//
// When the deployment is a production one and the site is launched, it checks
// that RESEND_API_KEY and CONTACT_TO_EMAIL are both set and not blank, and stops
// the build before `next build` when either is not. In every other case (a
// preview, a local or CI build, or a site that is not launched yet) it prints
// nothing and exits 0.
//
// The deployment kind comes from VERCEL_ENV alone, the same rule that chooses
// the email sender, never from the Node build mode. `pnpm build` runs it first;
// run it by hand with
//   node scripts/check-contact-env.mts
//
// Problems name the variables, never their values.

import { contactEnvProblems } from '../src/lib/contact-env.ts';
import { getDeploymentKind } from '../src/lib/deploy-info.ts';
import { siteConfig } from '../src/lib/site-config.ts';

const problems = contactEnvProblems({
  kind: getDeploymentKind(process.env),
  launched: siteConfig.launched,
  env: process.env,
});

if (problems.length > 0) {
  console.error(
    `Contact form: ${problems.join(' and ')} must be set in the Vercel Production environment before a launched build.`,
  );
  process.exitCode = 1;
}

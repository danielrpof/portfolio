import { getDeploymentKind } from './deploy-info';

// Page-view analytics run only on a production or a preview deployment. A local
// build, CI and `vercel dev` have no Vercel intake behind them, so the script
// would 404 there and log a console error.
export function analyticsEnabled(
  env: Readonly<Record<string, string | undefined>>,
): boolean {
  return getDeploymentKind(env) !== 'local';
}

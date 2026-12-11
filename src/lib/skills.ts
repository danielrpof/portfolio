// The skills list, in the order the page shows it. Plain data with a relative
// import, so tests and checks that run without a build can load it.
//
// Every item must link to public code: an item with no strong example is cut,
// never left unlinked. Each id is a proof target, so a missing target fails the
// type check.

import type { ProofTargetId } from './proof-links.ts';

export type SkillItem =
  | { id: ProofTargetId; label: string }
  | { id: ProofTargetId; messageKey: 'restApis' | 'auth' | 'migrations' };

export type SkillGroup = {
  key: 'frontend' | 'backend' | 'data' | 'cloud';
  items: readonly SkillItem[];
};

export const skillGroups = [
  {
    key: 'frontend',
    items: [
      { id: 'react', label: 'React' },
      { id: 'typescript', label: 'TypeScript' },
      { id: 'css', label: 'CSS' },
      { id: 'vitest', label: 'Vitest' },
    ],
  },
  {
    key: 'backend',
    items: [
      { id: 'go', label: 'Go' },
      { id: 'restApis', messageKey: 'restApis' },
      { id: 'auth', messageKey: 'auth' },
    ],
  },
  {
    key: 'data',
    items: [
      { id: 'postgresql', label: 'PostgreSQL' },
      { id: 'migrations', messageKey: 'migrations' },
      { id: 'sqlc', label: 'sqlc' },
    ],
  },
  {
    key: 'cloud',
    items: [
      { id: 'docker', label: 'Docker' },
      { id: 'githubActions', label: 'GitHub Actions' },
      { id: 'terraform', label: 'Terraform' },
      { id: 'azure', label: 'Azure' },
    ],
  },
] as const satisfies readonly SkillGroup[];

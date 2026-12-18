// The CI pipeline of drop-tracker at its pinned commit: its jobs, the jobs each
// one waits for and the job-level gate of the four jobs that carry one.
//
// Plain TypeScript with no imports, so the Node proof-link checker can load it
// next to the app. The checker compares job ids, `needs` lists and job-level
// `if` gates with the workflow file at the pin, so an edit here has to match
// that file. A gate is stored as its expression, without any `${{ }}` wrapper.

export const stages = [
  'checks',
  'security',
  'db',
  'build',
  'release',
  'deploy',
  'pr',
] as const;

export type StageId = (typeof stages)[number];

export type PipelineJob = {
  id: string;
  stage: StageId;
  needs: readonly string[];
  ifGate?: string;
};

const jobs = [
  { id: 'vet', stage: 'checks', needs: [] },
  { id: 'lint', stage: 'checks', needs: [] },
  { id: 'test', stage: 'checks', needs: [] },
  { id: 'frontend-test', stage: 'checks', needs: [] },
  { id: 'gitleaks', stage: 'security', needs: [] },
  { id: 'trivy-fs', stage: 'security', needs: [] },
  { id: 'changes', stage: 'db', needs: [] },
  { id: 'migration-check', stage: 'db', needs: ['changes'] },
  { id: 'n1-boot', stage: 'db', needs: ['changes'] },
  {
    id: 'build-scan',
    stage: 'build',
    needs: [
      'vet',
      'lint',
      'test',
      'gitleaks',
      'trivy-fs',
      'frontend-test',
      'migration-check',
      'n1-boot',
    ],
  },
  {
    id: 'release',
    stage: 'release',
    needs: ['build-scan'],
    ifGate: "github.event_name == 'push' && github.ref == 'refs/heads/main'",
  },
  {
    id: 'deploy',
    stage: 'deploy',
    needs: ['release'],
    ifGate:
      "github.event_name == 'push' && github.ref == 'refs/heads/main' && needs.release.outputs.should_release == 'true'",
  },
  {
    id: 'coverage-comment',
    stage: 'pr',
    needs: ['test', 'frontend-test'],
    ifGate: "!cancelled() && github.event_name == 'pull_request'",
  },
  {
    id: 'pr-title',
    stage: 'pr',
    needs: [],
    ifGate: "github.event_name == 'pull_request'",
  },
] as const satisfies readonly PipelineJob[];

export const pipelineGraph = { jobs };

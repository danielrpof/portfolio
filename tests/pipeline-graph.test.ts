// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkWorkflow } from '../scripts/check-proof-links.mts';
import {
  pipelineGraph,
  stages,
  type PipelineJob,
} from '../src/lib/pipeline-graph.ts';

const jobs: readonly PipelineJob[] = pipelineGraph.jobs;

// The workflow at the pin, reduced to its keys and its `needs` and `if` lines.
const fixture = readFileSync(
  new URL('./fixtures/pipeline-jobs.yml', import.meta.url),
  'utf8',
).replace(/\r\n/g, '\n');

// Replaces one piece of the fixture, and fails loudly if it is not there, so a
// mutation can never silently turn into "no change".
function mutate(from: string | RegExp, to: string): string {
  const next = fixture.replace(from, to);
  expect(next).not.toBe(fixture);
  return next;
}

describe('the job graph data', () => {
  it('holds the 14 jobs of the pipeline, each id once', () => {
    expect(jobs).toHaveLength(14);
    expect(new Set(jobs.map((job) => job.id)).size).toBe(14);
  });

  it('only waits for jobs that exist', () => {
    const ids = new Set(jobs.map((job) => job.id));
    for (const job of jobs) {
      for (const need of job.needs) {
        expect(ids.has(need), `${job.id} needs ${need}`).toBe(true);
      }
    }
  });

  it('puts every job in a known stage and gives every stage a job', () => {
    for (const job of jobs) expect(stages).toContain(job.stage);
    for (const stage of stages) {
      expect(
        jobs.some((job) => job.stage === stage),
        stage,
      ).toBe(true);
    }
  });

  it('gates only release, deploy, coverage-comment and pr-title', () => {
    const gated = jobs
      .filter((job) => job.ifGate !== undefined)
      .map((job) => job.id)
      .sort();
    expect(gated).toEqual([
      'coverage-comment',
      'deploy',
      'pr-title',
      'release',
    ]);
    expect(jobs.find((job) => job.id === 'deploy')?.ifGate).toContain(
      'should_release',
    );
  });

  it('keeps gates as bare expressions, without a ${{ }} wrapper', () => {
    for (const job of jobs) expect(job.ifGate ?? '').not.toContain('${{');
  });
});

describe('checkWorkflow', () => {
  it('finds no problem in the fixture', () => {
    expect(checkWorkflow(fixture)).toEqual([]);
  });

  it('gives the same answer twice for the same text', () => {
    const drifted = mutate(
      'needs: [changes]\n    runs-on',
      'needs: []\n    runs-on',
    );
    expect(checkWorkflow(drifted)).toEqual(checkWorkflow(drifted));
    expect(checkWorkflow(fixture)).toEqual(checkWorkflow(fixture));
  });

  it('reads the fixture with Windows line endings the same way', () => {
    expect(checkWorkflow(fixture.replace(/\n/g, '\r\n'))).toEqual([]);
  });

  it('reads a needs value written as a single string', () => {
    expect(
      checkWorkflow(mutate('needs: [build-scan]', 'needs: build-scan')),
    ).toEqual([]);
  });

  it('reads a gate written with and without the ${{ }} wrapper', () => {
    expect(
      checkWorkflow(
        mutate(
          "if: ${{ !cancelled() && github.event_name == 'pull_request' }}",
          "if: '!cancelled() && github.event_name == ''pull_request'''",
        ),
      ),
    ).toEqual([]);
    expect(
      checkWorkflow(
        mutate(
          "    if: github.event_name == 'pull_request'\n    runs-on",
          "    if: ${{github.event_name == 'pull_request'}}\n    runs-on",
        ),
      ),
    ).toEqual([]);
  });

  it('names the job when a needs entry is removed', () => {
    const problems = checkWorkflow(
      mutate('needs: [test, frontend-test]', 'needs: [test]'),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('coverage-comment');
    expect(problems[0]).toContain('needs');
  });

  it('names the job when a needs entry is added', () => {
    const problems = checkWorkflow(
      mutate('needs: [release]', 'needs: [release, changes]'),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('deploy');
  });

  it('names both ids when a job is renamed', () => {
    const problems = checkWorkflow(mutate('  trivy-fs:\n', '  trivy:\n'));
    expect(problems.some((problem) => problem.includes('trivy-fs'))).toBe(true);
    expect(problems.some((problem) => problem.includes('trivy'))).toBe(true);
  });

  it('reports a deleted job, and that 13 jobs is not 14', () => {
    const problems = checkWorkflow(
      mutate(/ {2}pr-title:\n[\s\S]*?(?= {2}changes:)/, ''),
    );
    expect(problems.some((problem) => problem.includes('pr-title'))).toBe(true);
    expect(problems.some((problem) => problem.includes('13'))).toBe(true);
  });

  it('reports a fifteenth job', () => {
    const problems = checkWorkflow(
      `${fixture}  extra:\n    runs-on: ubuntu-latest\n`,
    );
    expect(problems.some((problem) => problem.includes('extra'))).toBe(true);
    expect(problems.some((problem) => problem.includes('15'))).toBe(true);
  });

  it('names the job when a gate changes', () => {
    const problems = checkWorkflow(
      mutate(
        "needs.release.outputs.should_release == 'true'",
        "needs.release.outputs.should_release == 'false'",
      ),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('deploy');
    expect(problems[0]).toContain('if');
  });

  it('names the job when a gate is dropped', () => {
    const problems = checkWorkflow(
      mutate(
        "    if: github.event_name == 'pull_request'\n    runs-on",
        '    runs-on',
      ),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('pr-title');
  });

  it('names the job when a gate appears on a job that had none', () => {
    const problems = checkWorkflow(
      mutate('  vet:\n', "  vet:\n    if: github.event_name == 'push'\n"),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('vet');
  });

  it('fails closed on text that is not YAML', () => {
    const problems = checkWorkflow('jobs: [unclosed\n  a: }{');
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('YAML');
  });

  it('fails closed when there is no jobs map', () => {
    for (const text of ['', 'name: x\n', 'jobs: []\n', 'jobs:\n', '- a\n']) {
      const problems = checkWorkflow(text);
      expect(problems.length, JSON.stringify(text)).toBeGreaterThan(0);
    }
  });

  it('fails closed on a job that is not a map, and on a needs of another shape', () => {
    expect(
      checkWorkflow(
        mutate('  vet:\n    runs-on: ubuntu-latest\n', '  vet: x\n'),
      ).length,
    ).toBeGreaterThan(0);
    const problems = checkWorkflow(mutate('needs: [changes]', 'needs: 3'));
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join('\n')).toContain('migration-check');
  });
});

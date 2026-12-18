import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { pipelineGraph, stages, type StageId } from '@/lib/pipeline-graph';
import type { DrawingLabels } from '@/lib/pipeline-layout';
import { PipelineDiagram } from './PipelineDiagram';

// Labels the measured width table knows.
const drawing: DrawingLabels = {
  checks: 'Checks',
  security: 'Security',
  db: 'Database and boot',
  pr: 'PR only',
  releaseGate: ['push to main only'],
  deployGate: ['push to main, only', 'when a release is cut'],
};

const labels = Object.fromEntries(
  stages.map((stage) => [stage, `label-${stage}`]),
) as Record<StageId, string>;

function render(): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    <PipelineDiagram
      intro="the lead-in"
      stageLabels={labels}
      when={{
        build: 'when-build',
        release: 'when-release',
        deploy: 'when-deploy',
      }}
      after="after"
      formatList={(items) =>
        items.flatMap((item, index) => (index === 0 ? [item] : [' and ', item]))
      }
      proof={<a href="https://example.test/workflow">the workflow</a>}
      drawing={drawing}
    />,
  );
  return host;
}

const stageItems = (host: HTMLElement) => [
  ...host.querySelectorAll<HTMLElement>('figure > ul > li'),
];

// The job items of one stage, as the text each shows.
const jobTexts = (item: HTMLElement) =>
  [...item.querySelectorAll(':scope > ul > li')].map((li) =>
    li.textContent?.trim(),
  );

// The job-name spans of one stage item, in reading order.
const jobNames = (item: HTMLElement) =>
  [...item.querySelectorAll(':scope > ul > li > span:first-child')].map(
    (span) => span.textContent,
  );

describe('PipelineDiagram', () => {
  it('names the figure by its lead-in', () => {
    const figure = render().querySelector('figure')!;
    expect(figure.getAttribute('aria-labelledby')).toBe('ci-eq-intro');
    expect(figure.querySelector('p#ci-eq-intro')?.textContent).toBe(
      'the lead-in',
    );
  });

  it('lists the seven stages in the order of the graph, each with its label', () => {
    const items = stageItems(render());
    expect(items).toHaveLength(7);
    expect(items.map((item) => item.firstElementChild?.textContent)).toEqual(
      stages.map((stage) => `label-${stage}`),
    );
  });

  it('lists the jobs of each stage in graph order, and every job once', () => {
    const items = stageItems(render());
    const grouped = items.map(jobNames);
    expect(grouped).toEqual(
      stages.map((stage) =>
        pipelineGraph.jobs
          .filter((job) => job.stage === stage)
          .map((job) => job.id),
      ),
    );

    const all = grouped.flat();
    expect(all).toHaveLength(14);
    expect(new Set(all).size).toBe(14);
    expect([...all].sort()).toEqual(
      pipelineGraph.jobs.map((job) => job.id).sort(),
    );
  });

  it('writes what a job waits for inline, only in the stages with no condition line', () => {
    const items = stageItems(render());
    const byStage = (stage: StageId) => items[stages.indexOf(stage)];

    expect(jobTexts(byStage('db'))).toEqual([
      'changes',
      'migration-check, after changes',
      'n1-boot, after changes',
    ]);
    expect(jobTexts(byStage('pr'))).toEqual([
      'coverage-comment, after test and frontend-test',
      'pr-title',
    ]);

    for (const stage of ['build', 'release', 'deploy'] as const) {
      expect(jobTexts(byStage(stage)), stage).toEqual(jobNames(byStage(stage)));
    }
    for (const stage of ['checks', 'security'] as const) {
      expect(jobTexts(byStage(stage)), stage).toEqual(jobNames(byStage(stage)));
    }
  });

  it('shows a condition line for exactly Build & scan, Release and Deploy', () => {
    const items = stageItems(render());
    const lines = items.map(
      (item) => item.querySelector(':scope > p')?.textContent ?? null,
    );
    expect(lines).toEqual([
      null,
      null,
      null,
      'when-build',
      'when-release',
      'when-deploy',
      null,
    ]);
  });

  it('never translates a job name and never sets one in italics', () => {
    const host = render();
    const spans = [...host.querySelectorAll('li li span')];
    // 14 job names, and the four jobs waited for inline.
    expect(spans).toHaveLength(18);
    for (const span of spans) {
      expect(span.getAttribute('translate')).toBe('no');
      expect(span.closest('i')).toBeNull();
    }
    expect(host.querySelector('i')).toBeNull();
  });

  it('renders every stage as a list of jobs, whatever the count', () => {
    const items = stageItems(render());
    const counts = items.map((item) => jobNames(item).length);
    expect(Math.min(...counts)).toBe(1);
    expect(Math.max(...counts)).toBe(4);
    for (const item of items) {
      expect(item.querySelectorAll(':scope > ul')).toHaveLength(1);
    }
  });

  it('draws both layouts in the canvas above the lead-in, hidden from assistive technology', () => {
    const figure = render().querySelector('figure')!;
    const canvas = figure.querySelector('div[data-pipe-canvas]')!;
    expect(canvas).toBe(figure.firstElementChild);
    const svgs = [...canvas.querySelectorAll('svg')];
    expect(svgs.map((svg) => svg.getAttribute('data-direction'))).toEqual([
      'h',
      'v',
    ]);
    for (const svg of svgs) {
      expect(svg.getAttribute('aria-hidden')).toBe('true');
      expect(svg.getAttribute('focusable')).toBe('false');
      expect(svg.querySelectorAll('text').length).toBeGreaterThan(14);
    }
    expect(figure.querySelectorAll('svg')).toHaveLength(2);
  });

  it('gives each drawing its own arrowhead marker, used only by its own edges', () => {
    const figure = render().querySelector('figure')!;
    const markers = [...figure.querySelectorAll('marker')].map((m) => m.id);
    expect(markers).toEqual(['h-ah', 'v-ah']);

    for (const [direction, id] of [
      ['h', 'h-ah'],
      ['v', 'v-ah'],
    ] as const) {
      const svg = figure.querySelector(`svg[data-direction="${direction}"]`)!;
      const used = [...svg.querySelectorAll('path[marker-end]')].map((path) =>
        path.getAttribute('marker-end'),
      );
      expect(used.length).toBeGreaterThan(0);
      expect(new Set(used)).toEqual(new Set([`url(#${id})`]));
    }
  });

  it('keeps the stage list as the only list in the figure', () => {
    const figure = render().querySelector('figure')!;
    expect(figure.querySelectorAll(':scope > ul')).toHaveLength(1);
    expect(figure.querySelectorAll('svg ul, svg li')).toHaveLength(0);
  });

  it('draws every job once in each layout and gives each element its step', () => {
    const figure = render().querySelector('figure')!;
    for (const svg of figure.querySelectorAll('svg')) {
      const pills = [...svg.querySelectorAll('rect[data-box^="job:"]')].map(
        (rect) => rect.getAttribute('data-box'),
      );
      expect([...pills].sort()).toEqual(
        pipelineGraph.jobs.map((job) => `job:${job.id}`).sort(),
      );
      for (const g of svg.querySelectorAll('g[data-s]')) {
        const step = Number(g.getAttribute('data-s'));
        expect(step).toBeGreaterThanOrEqual(0);
        expect(step).toBeLessThanOrEqual(4);
        expect((g as SVGGElement).style.getPropertyValue('--s')).toBe(
          String(step),
        );
      }
    }
  });

  it('never inserts markup from a label', () => {
    const host = document.createElement('div');
    host.innerHTML = renderToStaticMarkup(
      <PipelineDiagram
        intro="the lead-in"
        stageLabels={labels}
        when={{}}
        after="after"
        formatList={(items) => items}
        proof={null}
        drawing={{ ...drawing, pr: 'PR only' }}
      />,
    );
    expect(host.querySelectorAll('svg script, svg style')).toHaveLength(0);
  });

  it('ends with the proof link and nothing else linked', () => {
    const figure = render().querySelector('figure')!;
    expect(figure.querySelectorAll('a')).toHaveLength(1);
    expect(figure.lastElementChild?.querySelector('a')?.textContent).toBe(
      'the workflow',
    );
  });
});

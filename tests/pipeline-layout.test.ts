// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pipelineGraph, type StageId } from '../src/lib/pipeline-graph.ts';
import {
  geometry,
  pipelineLayout,
  stepOf,
  steps,
  textWidth,
  type Direction,
  type DrawingLabels,
  type PipelineLayout,
} from '../src/lib/pipeline-layout.ts';

const locales = ['en', 'es'] as const;
const directions: Direction[] = ['h', 'v'];

type Pipeline = {
  stages: { checks: string; security: string; db: string };
  prDrawing: string;
  gates: { release: string; deploy: string };
};

const pipelineMessages = (locale: string): Pipeline =>
  (
    JSON.parse(
      readFileSync(
        new URL(`../src/messages/${locale}.json`, import.meta.url),
        'utf8',
      ),
    ) as { CaseStudy: { pipeline: Pipeline } }
  ).CaseStudy.pipeline;

const labelsFor = (locale: string): DrawingLabels => {
  const m = pipelineMessages(locale);
  return {
    checks: m.stages.checks,
    security: m.stages.security,
    db: m.stages.db,
    pr: m.prDrawing,
    releaseGate: m.gates.release.split('\n'),
    deployGate: m.gates.deploy.split('\n'),
  };
};

const GROUP_PADDING = 12;
const jobs = pipelineGraph.jobs;

const overlaps = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

const inside = (
  inner: { x: number; y: number; width: number; height: number },
  outer: { x: number; y: number; width: number; height: number },
) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

// The extent of every text the drawing sets, as a box in drawing units.
function textBoxes(layout: PipelineLayout) {
  const half = geometry.fontSize / 2;
  const boxes: {
    name: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }[] = [];
  for (const pill of layout.pills) {
    const width = textWidth(pill.end ? 'end' : 'job', pill.id);
    boxes.push({
      name: `job ${pill.id}`,
      x: pill.cx - width / 2,
      y: pill.cy - half,
      width,
      height: geometry.fontSize,
    });
  }
  for (const group of layout.groups) {
    const width = textWidth(group.dashed ? 'job' : 'stage', group.label);
    boxes.push({
      name: `stage ${group.stage}`,
      x: group.labelX,
      y: group.labelY - geometry.fontSize,
      width,
      height: geometry.fontSize,
    });
  }
  for (const gate of layout.gates) {
    const width = Math.max(...gate.lines.map((line) => textWidth('job', line)));
    boxes.push({
      name: `gate ${gate.stage}`,
      x: gate.x,
      y: gate.y - geometry.fontSize,
      width,
      height: geometry.fontSize + geometry.gateLine * (gate.lines.length - 1),
    });
  }
  return boxes;
}

describe.each(locales)('the pipeline layout with the %s labels', (locale) => {
  const labels = labelsFor(locale);

  describe.each(directions)('drawn in direction %s', (direction) => {
    const layout = pipelineLayout(direction, labels);

    it('has a finite, positive size', () => {
      expect(Number.isFinite(layout.width)).toBe(true);
      expect(Number.isFinite(layout.height)).toBe(true);
      expect(layout.width).toBeGreaterThan(0);
      expect(layout.height).toBeGreaterThan(0);
    });

    it('draws one pill for each job of the graph, and no two overlap', () => {
      expect(layout.pills).toHaveLength(14);
      expect(layout.pills.map((pill) => pill.id).sort()).toEqual(
        jobs.map((job) => job.id).sort(),
      );
      for (const [i, a] of layout.pills.entries()) {
        for (const b of layout.pills.slice(i + 1)) {
          expect(overlaps(a, b), `${a.id} and ${b.id}`).toBe(false);
        }
      }
    });

    it('keeps every pill inside the group box of its stage, where the stage has one', () => {
      const boxed = new Map(layout.groups.map((g) => [g.stage, g]));
      expect([...boxed.keys()].sort()).toEqual(
        ['checks', 'db', 'pr', 'security'].sort(),
      );
      for (const pill of layout.pills) {
        const stage = jobs.find((job) => job.id === pill.id)!.stage;
        const group = boxed.get(stage);
        if (group) expect(inside(pill, group), pill.id).toBe(true);
      }
    });

    it('makes every group box at least its label plus twice the padding', () => {
      for (const group of layout.groups) {
        const label = textWidth(group.dashed ? 'job' : 'stage', group.label);
        expect(group.width, group.stage).toBeGreaterThanOrEqual(
          label + 2 * GROUP_PADDING,
        );
      }
    });

    it('keeps every text inside the drawing', () => {
      for (const box of textBoxes(layout)) {
        expect(box.x, box.name).toBeGreaterThanOrEqual(0);
        expect(box.y, box.name).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, box.name).toBeLessThanOrEqual(layout.width);
        expect(box.y + box.height, box.name).toBeLessThanOrEqual(layout.height);
      }
    });

    it('draws every needs edge of the graph, and nothing the graph does not say', () => {
      for (const job of jobs) {
        for (const need of job.needs) {
          expect(
            layout.edges.some(
              (edge) => edge.to === job.id && edge.from.includes(need),
            ),
            `${need} to ${job.id}`,
          ).toBe(true);
        }
        if (job.needs.length > 0) {
          // The edge that ends at the job carries the arrowhead.
          expect(
            layout.edges.some((edge) => edge.to === job.id && edge.arrow),
            `arrow into ${job.id}`,
          ).toBe(true);
        }
      }
      for (const edge of layout.edges) {
        const target = jobs.find((job) => job.id === edge.to)!;
        for (const from of edge.from) {
          expect(target.needs, `${from} to ${edge.to}`).toContain(from);
        }
      }
    });

    it('draws exactly two dashed edges, both into coverage-comment', () => {
      const dashed = layout.edges.filter((edge) => edge.dash);
      expect(dashed).toHaveLength(2);
      expect(dashed.every((edge) => edge.to === 'coverage-comment')).toBe(true);
      expect(dashed.flatMap((edge) => edge.from).sort()).toEqual([
        'frontend-test',
        'test',
      ]);
      expect(dashed.every((edge) => edge.arrow)).toBe(true);
    });

    it('fills only the deploy pill and dashes only the pull-request group', () => {
      expect(layout.pills.filter((pill) => pill.end).map((p) => p.id)).toEqual([
        'deploy',
      ]);
      expect(
        layout.groups.filter((group) => group.dashed).map((g) => g.stage),
      ).toEqual(['pr']);
    });

    it('gives every element its step from the step table', () => {
      for (const pill of layout.pills) {
        expect(pill.step, pill.id).toBe(steps[pill.id] ?? 0);
      }
      for (const edge of layout.edges) {
        expect(edge.step, `into ${edge.to}`).toBe(stepOf(edge.to));
      }
      for (const group of layout.groups) {
        expect(group.step, group.stage).toBe(group.stage === 'pr' ? 1 : 0);
      }
      expect(
        Object.fromEntries(layout.gates.map((gate) => [gate.stage, gate.step])),
      ).toEqual({ release: 3, deploy: 4 });
      const all = [
        ...layout.pills.map((p) => p.step),
        ...layout.edges.map((e) => e.step),
        ...layout.groups.map((g) => g.step),
        ...layout.gates.map((g) => g.step),
      ];
      expect(Math.min(...all)).toBe(0);
      expect(Math.max(...all)).toBe(4);
    });

    it('returns the same geometry for the same input', () => {
      expect(pipelineLayout(direction, labels)).toEqual(layout);
      expect(pipelineLayout(direction, { ...labels })).toEqual(layout);
    });
  });

  it('draws the left-to-right layout wider than the top-to-bottom one', () => {
    expect(pipelineLayout('h', labels).width).toBeGreaterThan(
      pipelineLayout('v', labels).width,
    );
  });

  it('writes each gate caption in at most two lines of at most 24 characters', () => {
    for (const caption of [labels.releaseGate, labels.deployGate]) {
      expect(caption.length).toBeGreaterThanOrEqual(1);
      expect(caption.length).toBeLessThanOrEqual(2);
      for (const line of caption) {
        expect(line.length).toBeGreaterThan(0);
        expect(line.length).toBeLessThanOrEqual(24);
      }
    }
  });
});

describe('the pipeline layout needs a measured width for every label', () => {
  const labels = labelsFor('en');

  it('throws, naming the style and text, on a stage label the table lacks', () => {
    for (const direction of directions) {
      expect(() =>
        pipelineLayout(direction, { ...labels, checks: 'Not measured' }),
      ).toThrow('No measured width for stage text "Not measured"');
    }
  });

  it('throws on a PR label or a gate line the table lacks', () => {
    expect(() => pipelineLayout('h', { ...labels, pr: 'Nope' })).toThrow(
      'No measured width for job text "Nope"',
    );
    expect(() =>
      pipelineLayout('v', {
        ...labels,
        deployGate: ['push to main, only', 'x'],
      }),
    ).toThrow('No measured width for job text "x"');
  });

  it('does not take an inherited property for a measured width', () => {
    expect(() => textWidth('job', 'constructor')).toThrow(
      'No measured width for job text "constructor"',
    );
  });

  it('holds a width for every job id, both stage and gate sets and both locales', () => {
    for (const job of jobs) {
      expect(textWidth('job', job.id)).toBeGreaterThan(0);
    }
    expect(textWidth('end', 'deploy')).toBeGreaterThan(0);
    for (const locale of locales) {
      const l = labelsFor(locale);
      for (const stage of ['checks', 'security', 'db'] as const) {
        expect(textWidth('stage', l[stage])).toBeGreaterThan(0);
      }
      expect(textWidth('job', l.pr)).toBeGreaterThan(0);
      for (const line of [...l.releaseGate, ...l.deployGate]) {
        expect(textWidth('job', line)).toBeGreaterThan(0);
      }
    }
  });
});

describe('the step table', () => {
  it('numbers the run-through from 0 to 4 as the design says', () => {
    const stages: Record<string, StageId> = Object.fromEntries(
      jobs.map((job) => [job.id, job.stage]),
    );
    expect(steps).toEqual({
      'migration-check': 1,
      'n1-boot': 1,
      'coverage-comment': 1,
      'pr-title': 1,
      'build-scan': 2,
      release: 3,
      deploy: 4,
    });
    for (const id of Object.keys(steps)) expect(stages[id]).toBeDefined();
    expect(stepOf('vet')).toBe(0);
  });
});

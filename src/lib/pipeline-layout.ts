// The geometry of the CI pipeline drawing, in two layouts: left to right for a
// wide figure and top to bottom for a narrow one.
//
// The layouts are generated from the checked job graph: every pill is a job,
// every edge follows a `needs` list and the dashed edges are the ones the
// pull-request-only job needs. Text widths come from the measured table, never
// from estimates; a label the table lacks throws, so changing a job or a label
// without measuring it again fails at once.
//
// Plain data and pure functions with relative imports only, so the unit tests
// and the server render share one source.

import {
  pipelineGraph,
  type PipelineJob,
  type StageId,
} from './pipeline-graph.ts';
import { textWidths } from './pipeline-widths.ts';

export type Direction = 'h' | 'v';
export type TextStyle = keyof typeof textWidths;

// The translated text the drawing carries; job names are the same in every
// locale and come from the graph. A gate caption is a list of lines.
export type DrawingLabels = {
  checks: string;
  security: string;
  db: string;
  pr: string;
  releaseGate: readonly string[];
  deployGate: readonly string[];
};

export type Box = { x: number; y: number; width: number; height: number };

export type DrawnGroup = Box & {
  stage: StageId;
  label: string;
  labelX: number;
  labelY: number;
  step: number;
  dashed: boolean;
};

export type DrawnPill = Box & {
  id: string;
  cx: number;
  cy: number;
  step: number;
  end: boolean;
};

// `from` and `to` name the jobs an edge connects; a bus piece lists every job
// that feeds it.
export type DrawnEdge = {
  d: string;
  step: number;
  arrow: boolean;
  dash: boolean;
  from: readonly string[];
  to: string;
};

export type DrawnGate = {
  stage: 'release' | 'deploy';
  x: number;
  y: number;
  lines: readonly string[];
  step: number;
};

export type PipelineLayout = {
  width: number;
  height: number;
  groups: DrawnGroup[];
  pills: DrawnPill[];
  edges: DrawnEdge[];
  gates: DrawnGate[];
};

// The run-through step of a job's pill and of the edge into it: 0 for the
// parallel stages, then the jobs that wait, then each later stage in turn.
export const steps: Readonly<Record<string, number>> = {
  'migration-check': 1,
  'n1-boot': 1,
  'coverage-comment': 1,
  'pr-title': 1,
  'build-scan': 2,
  release: 3,
  deploy: 4,
};

export const stepOf = (id: string): number => steps[id] ?? 0;

// The widest text the drawing sets, the table's value for a style and text.
export function textWidth(style: TextStyle, text: string): number {
  const table: Record<string, number> = textWidths[style];
  if (!Object.hasOwn(table, text)) {
    throw new Error(
      `No measured width for ${style} text "${text}". Measure the labels again (see the README, "Browser tests on Linux").`,
    );
  }
  return table[text];
}

// Geometry constants, in drawing units.
const PH = 30; // pill height
const GP = 12; // group padding
const LB = 28; // label band at the top of a group
const GATE_DESCENT = 3;

// What the component needs to draw the geometry: corner radii, the distance
// between the lines of a caption and the size every label is set at.
export const geometry = {
  pillRadius: 6,
  groupRadius: 12,
  gateLine: 17,
  fontSize: 14,
} as const;

const jobs: readonly PipelineJob[] = pipelineGraph.jobs;

const needsOf = (id: string): readonly string[] => {
  const job = jobs.find((candidate) => candidate.id === id);
  if (job === undefined) throw new Error(`The job graph has no job "${id}"`);
  return job.needs;
};

const idsOf = (stage: StageId): string[] =>
  jobs.filter((job) => job.stage === stage).map((job) => job.id);

// The one job of a stage drawn as its own pill.
const onlyOf = (stage: StageId): string => {
  const ids = idsOf(stage);
  if (ids.length !== 1) {
    throw new Error(`Stage "${stage}" has ${ids.length} jobs, expected one`);
  }
  return ids[0];
};

const pillWidth = (id: string, padding: number): number =>
  Math.ceil(textWidth(id === 'deploy' ? 'end' : 'job', id)) + 2 * padding;

const widest = (style: TextStyle, lines: readonly string[]): number =>
  Math.max(0, ...lines.map((line) => textWidth(style, line)));

// A caption's lowest point: its last line's baseline plus the descent.
const captionBottom = (y: number, lines: readonly string[]): number =>
  y + geometry.gateLine * (lines.length - 1) + GATE_DESCENT;

type Placed = DrawnPill & { r: number; b: number };

function createKit() {
  const groups: DrawnGroup[] = [];
  const pills = new Map<string, Placed>();
  const edges: DrawnEdge[] = [];
  const gates: DrawnGate[] = [];

  const pill = (id: string, x: number, y: number, padding: number): Placed => {
    const width = pillWidth(id, padding);
    const placed: Placed = {
      id,
      x,
      y,
      width,
      height: PH,
      cx: x + width / 2,
      cy: y + PH / 2,
      step: stepOf(id),
      end: id === 'deploy',
      r: x + width,
      b: y + PH,
    };
    pills.set(id, placed);
    return placed;
  };

  const edge = (
    step: number,
    d: string,
    from: readonly string[],
    to: string,
    { arrow = false, dash = false } = {},
  ) => {
    edges.push({ d, step, arrow, dash, from, to });
  };

  const group = (
    stage: StageId,
    label: string,
    step: number,
    box: Box,
    dashed = false,
  ) => {
    groups.push({
      stage,
      label,
      ...box,
      labelX: box.x + GP,
      labelY: box.y + 19,
      step,
      dashed,
    });
  };

  const gate = (
    stage: 'release' | 'deploy',
    x: number,
    y: number,
    lines: readonly string[],
  ) => {
    gates.push({ stage, x, y, lines, step: stepOf(stage) });
  };

  const get = (id: string): Placed => {
    const placed = pills.get(id);
    if (placed === undefined) throw new Error(`"${id}" is not placed`);
    return placed;
  };

  const finish = (width: number, height: number): PipelineLayout => ({
    width,
    height,
    groups,
    pills: [...pills.values()].map(
      ({ id, x, y, width, height, cx, cy, step, end }): DrawnPill => ({
        id,
        x,
        y,
        width,
        height,
        cx,
        cy,
        step,
        end,
      }),
    ),
    edges,
    gates,
  });

  return { pill, edge, group, gate, get, finish };
}

// The jobs of the database stage: the one that waits for nothing, and the ones
// that wait for it.
function dbJobs() {
  const ids = idsOf('db');
  const root = ids.find((id) => needsOf(id).length === 0);
  if (root === undefined) throw new Error('The database stage has no root job');
  return { root, leaves: ids.filter((id) => id !== root) };
}

// The jobs of the pull-request stage: the one that waits (its edges are
// dashed) and the ones that do not.
function prJobs() {
  const ids = idsOf('pr');
  const linked = ids.find((id) => needsOf(id).length > 0);
  if (linked === undefined) throw new Error('The PR stage has no linked job');
  const free = ids.find((id) => id !== linked);
  if (free === undefined) throw new Error('The PR stage has no free job');
  return { linked, free };
}

// Left to right, for a wide figure.
function layoutH(labels: DrawingLabels): PipelineLayout {
  const K = createKit();
  const PX = 12;
  const RG = 8; // row gap
  const GG = 14; // group gap
  const CG = 30; // changes to checks gap
  const MG = 46; // stage margin
  const width = (id: string) => pillWidth(id, PX);

  const checks = idsOf('checks');
  const security = idsOf('security');
  const { root, leaves } = dbJobs();
  const { linked, free } = prJobs();
  const build = onlyOf('build');
  const release = onlyOf('release');
  const deploy = onlyOf('deploy');

  const inner = Math.max(
    ...checks.map(width),
    ...security.map(width),
    width(root) + CG + Math.max(...leaves.map(width)),
    textWidth('stage', labels.checks),
    textWidth('stage', labels.security),
    textWidth('stage', labels.db),
  );
  const GW = inner + 2 * GP;
  let y = 0;

  const column = (
    stage: 'checks' | 'security',
    ids: string[],
    label: string,
  ) => {
    const height = LB + ids.length * PH + (ids.length - 1) * RG + GP;
    K.group(stage, label, 0, { x: 0, y, width: GW, height });
    ids.forEach((id, i) => K.pill(id, GP, y + LB + i * (PH + RG), PX));
    const top = y;
    y += height + GG;
    return top;
  };
  const checksTop = column('checks', checks, labels.checks);
  column('security', security, labels.security);

  // Database and boot: the root job, then the jobs that wait for it.
  const dbHeight = LB + leaves.length * PH + (leaves.length - 1) * RG + GP;
  K.group('db', labels.db, 0, { x: 0, y, width: GW, height: dbHeight });
  const rootPill = K.pill(root, GP, y + LB + (dbHeight - LB - GP - PH) / 2, PX);
  const leafX = GP + width(root) + CG;
  const leafPills = leaves.map((id, i) =>
    K.pill(id, leafX, y + LB + i * (PH + RG), PX),
  );
  const elbowX = rootPill.r + CG / 2;
  leafPills.forEach((leaf, i) => {
    const d =
      i === 0
        ? `M${rootPill.r},${rootPill.cy} H${elbowX} V${leaf.cy} H${leaf.x - 1}`
        : `M${elbowX},${rootPill.cy} V${leaf.cy} H${leaf.x - 1}`;
    K.edge(stepOf(leaf.id), d, [root], leaf.id, { arrow: true });
  });
  y += dbHeight;

  // The bus into the build job, to the right of the left-hand stages.
  const busX = GW + 20;
  const feeders = needsOf(build).map(K.get);
  const feederIds = feeders.map((p) => p.id);
  for (const p of feeders) {
    K.edge(stepOf(build), `M${p.r},${p.cy} H${busX}`, [p.id], build);
  }
  const ys = feeders.map((p) => p.cy);
  K.edge(
    stepOf(build),
    `M${busX},${Math.min(...ys)} V${Math.max(...ys)}`,
    feederIds,
    build,
  );
  const security0 = K.get(security[0]);
  const security1 = K.get(security[security.length - 1]);
  const busY = (security0.cy + security1.cy) / 2;
  const buildPill = K.pill(build, busX + 36, busY - PH / 2, PX);
  K.edge(
    stepOf(build),
    `M${busX},${busY} H${buildPill.x - 1}`,
    feederIds,
    build,
    {
      arrow: true,
    },
  );
  const releasePill = K.pill(release, buildPill.r + MG, buildPill.y, PX);
  K.edge(
    stepOf(release),
    `M${buildPill.r},${busY} H${releasePill.x - 1}`,
    [build],
    release,
    { arrow: true },
  );
  const releaseGateWidth = widest('job', labels.releaseGate);
  const deployPill = K.pill(
    deploy,
    Math.max(releasePill.r + MG, releasePill.x + releaseGateWidth + 20),
    buildPill.y,
    PX,
  );
  K.edge(
    stepOf(deploy),
    `M${releasePill.r},${busY} H${deployPill.x - 1}`,
    [release],
    deploy,
    { arrow: true },
  );
  const releaseGateY = releasePill.b + 20;
  const deployGateY = deployPill.b + 20;
  K.gate('release', releasePill.x, releaseGateY, labels.releaseGate);
  K.gate('deploy', deployPill.x, deployGateY, labels.deployGate);

  // The pull-request-only branch, level with the Checks stage.
  const checksHeight = LB + checks.length * PH + (checks.length - 1) * RG + GP;
  const prX = busX + 26;
  const prWidth =
    Math.max(width(linked), width(free), textWidth('job', labels.pr)) + 2 * GP;
  K.group(
    'pr',
    labels.pr,
    1,
    { x: prX, y: checksTop, width: prWidth, height: checksHeight },
    true,
  );
  const needed = needsOf(linked).map(K.get);
  K.pill(
    free,
    prX + GP,
    (K.get(checks[0]).cy + K.get(checks[1]).cy) / 2 - PH / 2,
    PX,
  );
  const linkedPill = K.pill(
    linked,
    prX + GP,
    (needed[0].cy + needed[needed.length - 1].cy) / 2 - PH / 2,
    PX,
  );
  const mid = busX + 13;
  for (const p of needed) {
    K.edge(
      stepOf(linked),
      `M${busX},${p.cy} H${mid} V${linkedPill.cy} H${linkedPill.x - 1}`,
      [p.id],
      linked,
      { arrow: true, dash: true },
    );
  }

  const right = Math.max(
    deployPill.r,
    deployPill.x + widest('job', labels.deployGate),
    prX + prWidth,
  );
  const bottom = Math.max(
    y,
    captionBottom(deployGateY, labels.deployGate),
    captionBottom(releaseGateY, labels.releaseGate),
  );
  return K.finish(Math.ceil(right), Math.ceil(bottom));
}

// Top to bottom, for a narrow figure.
function layoutV(labels: DrawingLabels): PipelineLayout {
  const K = createKit();
  const PX = 10;
  const HG = 6; // gap between pills in a row
  const GG = 22; // group gap
  const width = (id: string) => pillWidth(id, PX);
  const rowWidth = (ids: readonly string[]) =>
    ids.reduce((sum, id) => sum + width(id), 0) + (ids.length - 1) * HG;

  const checks = idsOf('checks');
  const security = idsOf('security');
  const { root, leaves } = dbJobs();
  const { linked, free } = prJobs();
  const build = onlyOf('build');
  const release = onlyOf('release');
  const deploy = onlyOf('deploy');

  const inner = Math.max(
    rowWidth(checks),
    rowWidth(security),
    rowWidth(leaves),
    rowWidth([free, linked]) + 20,
    textWidth('stage', labels.checks),
    textWidth('stage', labels.security),
    textWidth('stage', labels.db),
    textWidth('job', labels.pr),
  );
  const GW = inner + 2 * GP;
  const busX = GW + 14;
  let y = 0;

  const row = (ids: readonly string[], rowY: number) => {
    let x = GP;
    for (const id of ids) {
      K.pill(id, x, rowY, PX);
      x += width(id) + HG;
    }
  };
  // The jobs of a row drop to a comb line that runs right to the bus.
  const comb = (ids: readonly string[], lineY: number) => {
    for (const id of ids) {
      const p = K.get(id);
      K.edge(stepOf(build), `M${p.cx},${p.b} V${lineY}`, [id], build);
    }
    const left = Math.min(...ids.map((id) => K.get(id).cx));
    K.edge(stepOf(build), `M${left},${lineY} H${busX}`, ids, build);
  };

  const groupHeight = LB + PH + GP;
  K.group('checks', labels.checks, 0, {
    x: 0,
    y,
    width: GW,
    height: groupHeight,
  });
  row(checks, y + LB);
  const checksLine = y + groupHeight + 12;
  comb(checks, checksLine);
  y = checksLine + 14;

  // The PR-only branch hangs off the jobs its job needs.
  K.group(
    'pr',
    labels.pr,
    1,
    { x: 0, y, width: GW, height: groupHeight },
    true,
  );
  const needed = needsOf(linked).map(K.get);
  const linkedWidth = width(linked);
  const linkedX = Math.min(
    Math.max(
      (needed[0].cx + needed[needed.length - 1].cx) / 2 - linkedWidth / 2,
      GP + width(free) + 14,
    ),
    GW - GP - linkedWidth,
  );
  const linkedPill = K.pill(linked, linkedX, y + LB, PX);
  K.pill(free, GP, y + LB, PX);
  const turn = linkedPill.y - 9;
  for (const p of needed) {
    K.edge(
      stepOf(linked),
      `M${p.cx},${checksLine} V${turn} H${linkedPill.cx} V${linkedPill.y - 1}`,
      [p.id],
      linked,
      { arrow: true, dash: true },
    );
  }
  y += groupHeight + GG;

  K.group('security', labels.security, 0, {
    x: 0,
    y,
    width: GW,
    height: groupHeight,
  });
  row(security, y + LB);
  const securityLine = y + groupHeight + 12;
  comb(security, securityLine);
  y = securityLine + 14;

  const dbHeight = LB + PH + 24 + PH + GP;
  K.group('db', labels.db, 0, { x: 0, y, width: GW, height: dbHeight });
  const rootPill = K.pill(root, GP, y + LB, PX);
  row(leaves, rootPill.b + 24);
  const elbowY = rootPill.b + 12;
  leaves.forEach((id, i) => {
    const leaf = K.get(id);
    const d =
      i === 0
        ? `M${rootPill.cx},${rootPill.b} V${elbowY} H${leaf.cx} V${leaf.y - 1}`
        : `M${rootPill.cx},${elbowY} H${leaf.cx} V${leaf.y - 1}`;
    K.edge(stepOf(id), d, [root], id, { arrow: true });
  });
  const dbLine = y + dbHeight + 12;
  comb(leaves, dbLine);

  const turnY = dbLine + 20;
  K.edge(
    stepOf(build),
    `M${busX},${checksLine} V${turnY}`,
    needsOf(build),
    build,
  );
  const buildPill = K.pill(build, GP, turnY + 22, PX);
  K.edge(
    stepOf(build),
    `M${busX},${turnY} H${buildPill.cx} V${buildPill.y - 1}`,
    needsOf(build),
    build,
    { arrow: true },
  );
  const releasePill = K.pill(release, GP, buildPill.b + 30, PX);
  K.edge(
    stepOf(release),
    `M${buildPill.cx},${buildPill.b} V${releasePill.y - 1}`,
    [build],
    release,
    { arrow: true },
  );
  const deployPill = K.pill(deploy, GP, releasePill.b + 30, PX);
  K.edge(
    stepOf(deploy),
    `M${releasePill.cx},${releasePill.b} V${deployPill.y - 1}`,
    [release],
    deploy,
    { arrow: true },
  );
  const releaseGateX = releasePill.r + 12;
  const releaseGateY = releasePill.cy + 4.5;
  const deployGateX = deployPill.r + 12;
  const deployGateY = deployPill.cy - 4;
  K.gate('release', releaseGateX, releaseGateY, labels.releaseGate);
  K.gate('deploy', deployGateX, deployGateY, labels.deployGate);

  const right = Math.max(
    busX,
    releaseGateX + widest('job', labels.releaseGate),
    deployGateX + widest('job', labels.deployGate),
  );
  const bottom = Math.max(
    deployPill.b + 12,
    captionBottom(releaseGateY, labels.releaseGate),
    captionBottom(deployGateY, labels.deployGate),
  );
  return K.finish(Math.ceil(right), Math.ceil(bottom));
}

export function pipelineLayout(
  direction: Direction,
  labels: DrawingLabels,
): PipelineLayout {
  return direction === 'h' ? layoutH(labels) : layoutV(labels);
}

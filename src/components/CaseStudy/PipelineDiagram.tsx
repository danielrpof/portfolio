import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { pipelineGraph, stages, type StageId } from '@/lib/pipeline-graph';
import {
  geometry,
  pipelineLayout,
  type Direction,
  type DrawingLabels,
} from '@/lib/pipeline-layout';
import styles from './PipelineDiagram.module.css';

// How far a drawing may grow past its natural width: the left-to-right one
// stays close to its size, the top-to-bottom one may grow a little more so its
// text stays readable on a phone.
const maxScale: Record<Direction, number> = { h: 1.2, v: 1.35 };

// One arrowhead marker per drawing: ids must be unique in the document.
const markerIds: Record<Direction, string> = { h: 'h-ah', v: 'v-ah' };

// Each drawn element carries the step of the run-through it belongs to.
const stepProps = (step: number) => ({
  'data-s': step,
  style: { '--s': step } as CSSProperties,
});

// One drawing of the pipeline, as SVG text and shapes. Its geometry is
// generated from the checked job graph (see pipeline-layout), never drawn by
// hand, and every label is JSX text, which React escapes. The drawing is a
// picture of what the stage list below it says in words, so it is hidden from
// assistive technology.
function Drawing({
  direction,
  labels,
}: {
  direction: Direction;
  labels: DrawingLabels;
}) {
  const layout = pipelineLayout(direction, labels);
  const marker = markerIds[direction];
  const size = geometry.fontSize;

  return (
    <svg
      className={direction === 'h' ? styles.across : styles.down}
      data-direction={direction}
      viewBox={`-1 -1 ${layout.width + 2} ${layout.height + 2}`}
      aria-hidden="true"
      focusable="false"
      style={{
        maxInlineSize: `${Math.round(layout.width * maxScale[direction] * 100) / 100}px`,
      }}
    >
      <defs>
        <marker
          id={marker}
          viewBox="0 0 8 8"
          refX={7}
          refY={4}
          markerWidth={7}
          markerHeight={7}
          orient="auto-start-reverse"
        >
          <path className={styles.arrowhead} d="M0,0 L8,4 L0,8 z" />
        </marker>
      </defs>
      {layout.groups.map((group) => (
        <g key={group.stage} {...stepProps(group.step)}>
          <rect
            className={group.dashed ? styles.groupPr : styles.group}
            data-box={`stage:${group.stage}`}
            x={group.x}
            y={group.y}
            width={group.width}
            height={group.height}
            rx={geometry.groupRadius}
          />
          <text
            className={group.dashed ? styles.prLabel : styles.stageLabel}
            data-for={`stage:${group.stage}`}
            x={group.labelX}
            y={group.labelY}
            fontSize={size}
          >
            {group.label}
          </text>
        </g>
      ))}
      {layout.edges.map((edge, index) => (
        <g key={`${edge.to}-${index}`} {...stepProps(edge.step)}>
          <path
            className={edge.dash ? styles.edgeDashed : styles.edge}
            d={edge.d}
            markerEnd={edge.arrow ? `url(#${marker})` : undefined}
          />
        </g>
      ))}
      {layout.pills.map((pill) => (
        <g key={pill.id} {...stepProps(pill.step)}>
          <rect
            className={pill.end ? styles.pillEnd : styles.pill}
            data-box={`job:${pill.id}`}
            x={pill.x}
            y={pill.y}
            width={pill.width}
            height={pill.height}
            rx={geometry.pillRadius}
          />
          <text
            className={pill.end ? styles.pillLabelEnd : styles.pillLabel}
            data-for={`job:${pill.id}`}
            x={pill.cx}
            y={pill.cy}
            fontSize={size}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {pill.id}
          </text>
        </g>
      ))}
      {layout.gates.map((gate) => (
        <g key={gate.stage} {...stepProps(gate.step)}>
          <text
            className={styles.gate}
            x={gate.x}
            y={gate.y}
            fontSize={size}
            textAnchor="start"
          >
            {gate.lines.map((line, index) => (
              <tspan
                key={line}
                x={gate.x}
                dy={index === 0 ? 0 : geometry.gateLine}
              >
                {line}
              </tspan>
            ))}
          </text>
        </g>
      ))}
    </svg>
  );
}

// The CI pipeline figure: the drawing of the job graph, the lead-in that names
// the figure, the list of its stages and jobs, and the link to the workflow.
// The drawing and the list are both generated from the job graph the
// proof-link checker verifies against the workflow at the pin, so they always
// match the workflow and cannot be edited into a claim the code does not back.
// `when` holds the line under the stages that run only under a condition; a
// job in any other stage names the jobs it waits for inline. The list is the
// text equivalent of the drawing.
export function PipelineDiagram({
  intro,
  stageLabels,
  when,
  after,
  formatList,
  proof,
  drawing,
}: {
  intro: ReactNode;
  stageLabels: Record<StageId, ReactNode>;
  when: Partial<Record<StageId, ReactNode>>;
  after: ReactNode;
  formatList: (items: ReactElement[]) => ReactNode;
  proof: ReactNode;
  drawing: DrawingLabels;
}) {
  return (
    <figure className={styles.figure} aria-labelledby="ci-eq-intro">
      <div className={styles.canvas} data-pipe-canvas="">
        <Drawing direction="h" labels={drawing} />
        <Drawing direction="v" labels={drawing} />
      </div>
      <p id="ci-eq-intro" className={styles.intro}>
        {intro}
      </p>
      <ul className={styles.stages}>
        {stages.map((stage) => {
          const line = when[stage];

          return (
            <li key={stage} className={styles.stage}>
              <span className={styles.name}>{stageLabels[stage]}</span>
              <ul className={styles.jobs}>
                {pipelineGraph.jobs
                  .filter((job) => job.stage === stage)
                  .map((job) => (
                    <li key={job.id}>
                      <span translate="no">{job.id}</span>
                      {line === undefined && job.needs.length > 0 ? (
                        <>
                          , {after}{' '}
                          {formatList(
                            job.needs.map((need) => (
                              <span key={need} translate="no">
                                {need}
                              </span>
                            )),
                          )}
                        </>
                      ) : null}
                    </li>
                  ))}
              </ul>
              {line === undefined ? null : (
                <p className={styles.when}>{line}</p>
              )}
            </li>
          );
        })}
      </ul>
      <div className={styles.proof}>{proof}</div>
    </figure>
  );
}

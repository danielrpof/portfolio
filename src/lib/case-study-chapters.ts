import type en from '../messages/en.json';
import type { ChapterId as KnownChapterId } from './case-study-ids.ts';
import { excerpts } from './excerpts.ts';
import type { ProofTargetId } from './proof-links.ts';

type ChapterKey = keyof (typeof en)['CaseStudy']['chapters'];

// The blocks a chapter may place between its paragraphs.
export type BlockId =
  'video' | 'layers' | 'pipeline' | 'deployGuard' | 'ending';

// The pinned proof target each block links, or null for a block that links
// none of the three repositories. A block that names one is counted among the
// page's pinned links wherever it is placed.
export const blockProof = {
  video: null,
  layers: null,
  pipeline: 'ciPipeline',
  deployGuard: excerpts.deployGuard.target,
  ending: null,
} as const satisfies Record<BlockId, ProofTargetId | null>;

// The single source of the case study's chapter order, the heading message key
// of each, the proof targets each chapter links and the blocks it places. The
// ids come from case-study-ids.ts, which the layout's client code imports on
// its own. Plain data with relative imports only, so the Node checker can
// import it like proof-links.ts.
export const chapters = [
  { id: 'problem', key: 'problem', targets: [], blocks: [] },
  { id: 'demo', key: 'demo', targets: [], blocks: ['video'] },
  { id: 'architecture', key: 'architecture', targets: [], blocks: ['layers'] },
  {
    id: 'ci-pipeline',
    key: 'ciPipeline',
    targets: [],
    blocks: ['pipeline'],
  },
  {
    id: 'infrastructure',
    key: 'infrastructure',
    targets: [],
    blocks: ['deployGuard'],
  },
  {
    id: 'key-decisions',
    key: 'keyDecisions',
    targets: ['adr0001', 'adr0002', 'adr0003', 'adr0004'],
    blocks: [],
  },
  // Each bug lists its fixed file, then its regression test: three adjacent
  // pairs, in the order the bugs are told.
  {
    id: 'bugs',
    key: 'bugs',
    targets: [
      'composeFile',
      'serverMainTest',
      'migrateGo',
      'redactTest',
      'notifierGo',
      'notifierTimeoutTest',
    ],
    blocks: [],
  },
  { id: 'whats-next', key: 'whatsNext', targets: [], blocks: ['ending'] },
] as const satisfies readonly {
  id: KnownChapterId;
  key: ChapterKey;
  targets: readonly ProofTargetId[];
  blocks: readonly BlockId[];
}[];

type Chapter = (typeof chapters)[number];

export type ChapterId = Chapter['id'];

type ChapterOf<K extends ChapterId> = Extract<Chapter, { id: K }>;

// The proof targets and the blocks one chapter may use. A chapter that lists
// none has `never` here, so using one it did not declare fails the type check.
export type ChapterTargets<K extends ChapterId> =
  ChapterOf<K>['targets'][number];

export type ChapterBlocks<K extends ChapterId> = ChapterOf<K>['blocks'][number];

export { chapterHeadingId } from './case-study-ids.ts';

// How many pinned proof links the chapters declare in all: each chapter's
// targets, plus each placed block that links one.
export const pinnedLinkCount = () =>
  chapters.reduce(
    (total, chapter) =>
      total +
      chapter.targets.length +
      (chapter.blocks as readonly BlockId[]).filter(
        (block) => blockProof[block] !== null,
      ).length,
    0,
  );

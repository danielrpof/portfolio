import type { ReactNode } from 'react';
import type { routing } from '@/i18n/routing';
import type {
  ChapterBlocks,
  ChapterId,
  ChapterTargets,
} from '@/lib/case-study-chapters';

type Locale = (typeof routing.locales)[number];

// What a chapter hands the page: its one-paragraph introduction and, from the
// chapters that have more to say, the body that follows it.
export type ChapterBody = { intro: ReactNode; body?: ReactNode };

// One design decision: the record's number and title, then what it records as
// the problem, the choice and its trade-off. `target` is the pinned link to the
// record itself.
export type DecisionEntry<T> = {
  kind: 'decision';
  title: ReactNode;
  record: string;
  problem: ReactNode;
  choice: ReactNode;
  tradeOff: ReactNode;
  target: T;
};

// One bug: what went wrong, why, how it was fixed and what guards against it
// now, each told from the two files linked beside it. `fixTarget` is the fixed
// file and `testTarget` its regression test; an entry without both does not
// compile. `found` is shown only when a linked file records how the bug was
// found.
export type BugEntry<T> = {
  kind: 'bug';
  title: ReactNode;
  symptom: ReactNode;
  cause: ReactNode;
  fix: ReactNode;
  guarded: ReactNode;
  found?: ReactNode;
  fixTarget: T;
  testTarget: T;
};

// Every entry a ladder can show.
export type LadderEntry<T> = DecisionEntry<T> | BugEntry<T>;

// What a chapter may place: only the blocks its skeleton entry lists, and a
// ladder only for a proof target the chapter declares.
export type ChapterKit<K extends ChapterId> = {
  block: (name: ChapterBlocks<K>) => ReactNode;
  ladder: (entry: LadderEntry<ChapterTargets<K>>) => ReactNode;
};

// One per locale. Keyed by the chapter skeleton, so a locale that leaves a
// chapter out fails the type check.
export type CaseStudyContent = {
  summary: ReactNode;
  readingMinutes: number;
  chapters: { [K in ChapterId]: (kit: ChapterKit<K>) => ChapterBody };
};

// Established English terms in Spanish prose are set as foreign words, and the
// language tag makes a screen reader pronounce them in English. Never use it
// inside headings, names, code or identifiers.
export function Foreign({ children }: { children: ReactNode }) {
  return <i lang="en">{children}</i>;
}

// A job name, a file name or an identifier. It is never translated and never
// set in italics.
export function Code({ children }: { children: ReactNode }) {
  return <code translate="no">{children}</code>;
}

const jobName = (chunks: ReactNode) => <span translate="no">{chunks}</span>;
const codeName = (chunks: ReactNode) => <Code>{chunks}</Code>;

// Renderers for the rich tags in the messages and the content. `en` marks an
// English word inside a Spanish heading without italics; `foreign` is the
// italic term for prose. In English both leave the text as it is. `job` is a
// job name from the pipeline: never translated, never italic, in both locales.
// `code` is a file name or an identifier, set as inline code in both locales.
export function richTags(locale: Locale) {
  if (locale === 'es') {
    return {
      en: (chunks: ReactNode) => <span lang="en">{chunks}</span>,
      foreign: (chunks: ReactNode) => <Foreign>{chunks}</Foreign>,
      job: jobName,
      code: codeName,
    };
  }
  return {
    en: (chunks: ReactNode) => chunks,
    foreign: (chunks: ReactNode) => chunks,
    job: jobName,
    code: codeName,
  };
}

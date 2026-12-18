// The case study's chapter ids and the id of each chapter's heading, in a module
// with no imports. The layout's client code needs only these, so it must not
// pull in the chapters' content data. The id is an English slug in both
// locales and never collides with a homepage section id.
export const chapterIds = [
  'problem',
  'demo',
  'architecture',
  'ci-pipeline',
  'infrastructure',
  'key-decisions',
  'bugs',
  'whats-next',
] as const;

export type ChapterId = (typeof chapterIds)[number];

export const chapterHeadingId = (id: ChapterId) => `${id}-title`;

import type en from '@/messages/en.json';

type SectionKey = keyof (typeof en)['Sections'];

// The single source of section ids, order and message keys; later phases add
// content through it. The id is an English slug in both locales.
export const sections = [
  { id: 'drop-tracker', key: 'dropTracker' },
  { id: 'how-i-work', key: 'howIWork' },
  { id: 'other-projects', key: 'otherProjects' },
  { id: 'skills', key: 'skills' },
  { id: 'about', key: 'about' },
  { id: 'contact', key: 'contact' },
] as const satisfies readonly { id: string; key: SectionKey }[];

export type SectionId = (typeof sections)[number]['id'];

export const headingId = (id: SectionId) => `${id}-title`;

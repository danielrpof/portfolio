import en from '@/messages/en.json';
import es from '@/messages/es.json';
import type { routing } from './routing';

// en.json is the shape source: a key missing from es.json is a type error.
export const messages = { en, es } satisfies Record<
  (typeof routing.locales)[number],
  typeof en
>;

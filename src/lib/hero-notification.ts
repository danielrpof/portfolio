import type { DropEventType } from '@/components/DropNotification/DropNotification';

type HeroNotification = {
  marker: string;
  title: string;
  artist: string;
  watched: string;
  eventType: DropEventType;
  detectedAt: string;
};

// Copied from a real alert the product sent. These values are never edited: a
// field may be left out, never changed. The release date is deliberately not
// shown.
export const heroNotification = {
  marker: '🎤',
  title: 'Spit Propane',
  artist: 'Offset',
  watched: 'Gunna',
  eventType: 'guest_feature',
  detectedAt: '2026-12-03',
} as const satisfies HeroNotification;

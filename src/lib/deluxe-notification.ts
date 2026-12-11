export type DeluxeNotification = {
  marker: '💿';
  title: string;
  artist: string;
  previousTracks: number;
  currentTracks: number;
  eventType: 'deluxe_change';
  detectedAt: string;
  placeholder: boolean;
};

// Copied from a real alert the product sent. These values are never edited: a
// field may be left out, never changed. The alert had no body line, and its
// release link and cover image are deliberately not shown.
export const deluxeNotification = {
  marker: '💿',
  title: 'NITROUS',
  artist: 'Don Toliver',
  previousTracks: 16,
  currentTracks: 18,
  eventType: 'deluxe_change',
  detectedAt: '2026-12-05',
  placeholder: false,
} as const satisfies DeluxeNotification;

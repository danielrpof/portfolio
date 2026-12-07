// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { heroNotification } from './hero-notification';

// The hero shows a real alert. Its values may only change to match what the
// product actually sent, so any edit here needs the owner's confirmation.
describe('heroNotification', () => {
  it('holds exactly the values of the real alert', () => {
    expect(heroNotification).toStrictEqual({
      marker: '🎤',
      title: 'Spit Propane',
      artist: 'Offset',
      watched: 'Gunna',
      eventType: 'guest_feature',
      detectedAt: '2026-12-03',
    });
  });

  it('does not show a release date', () => {
    expect('releaseDate' in heroNotification).toBe(false);
  });
});

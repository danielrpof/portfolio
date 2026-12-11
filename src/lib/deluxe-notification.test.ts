// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { deluxeNotification } from './deluxe-notification';

// The section shows a real alert. Its values may only change to match what the
// product actually sent, so any edit here needs the owner's confirmation. The
// expected values are typed out here on purpose: a later edit to the constant
// fails this test.
describe('deluxeNotification', () => {
  it('holds exactly the values of the real alert', () => {
    expect(deluxeNotification).toStrictEqual({
      marker: '💿',
      title: 'NITROUS',
      artist: 'Don Toliver',
      previousTracks: 16,
      currentTracks: 18,
      eventType: 'deluxe_change',
      detectedAt: '2026-12-05',
      placeholder: false,
    });
  });

  it('has no body, no release date and no image', () => {
    expect('body' in deluxeNotification).toBe(false);
    expect('releaseDate' in deluxeNotification).toBe(false);
    expect('image' in deluxeNotification).toBe(false);
  });

  it('is not flagged as a stand-in', () => {
    expect(deluxeNotification.placeholder).toBe(false);
  });
});

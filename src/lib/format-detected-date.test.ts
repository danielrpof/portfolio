// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDetectedDate } from './format-detected-date';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('formatDetectedDate', () => {
  it('writes day, short month and year in British English', () => {
    expect(formatDetectedDate('2026-12-03', 'en')).toBe('3 Dec 2026');
    expect(formatDetectedDate('2026-11-13', 'en')).toBe('13 Nov 2026');
  });

  it('writes day, short month and year in Spanish', () => {
    expect(formatDetectedDate('2026-12-03', 'es')).toBe('3 dic 2026');
  });

  it('reads the date as a UTC calendar day, whatever the process time zone', () => {
    // The run under TZ=America/Bogota (UTC-5) must give the same day: a local
    // midnight parse would land on 2 Dec there.
    expect(formatDetectedDate('2026-12-03', 'en')).toBe('3 Dec 2026');
    expect(formatDetectedDate('2026-01-01', 'es')).toBe('1 ene 2026');
  });

  it('strips a trailing period from the month only', () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts').mockReturnValue([
      { type: 'day', value: '3.' },
      { type: 'literal', value: ' ' },
      { type: 'month', value: 'dic.' },
      { type: 'literal', value: ' ' },
      { type: 'year', value: '2026' },
    ]);

    expect(formatDetectedDate('2026-12-03', 'es')).toBe('3. dic 2026');
  });

  it.each(['2026-13-01', '2026-02-30', '03/12/2026', '', '2026-12-3'])(
    'throws a RangeError for %j',
    (input) => {
      expect(() => formatDetectedDate(input, 'en')).toThrow(RangeError);
    },
  );
});

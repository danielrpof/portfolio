import type { Locale } from 'next-intl';

// en-GB rather than en-US, so English reads "3 Dec 2026" and not "Dec 3, 2026".
const intlLocale = { en: 'en-GB', es: 'es' } as const satisfies Record<
  Locale,
  string
>;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

// Formats a 'YYYY-MM-DD' calendar date as day, short month and year. The date
// is read and formatted in UTC, so the server's time zone never shifts the day.
// Input that is not a real calendar date throws, so a typo fails the build
// instead of printing a wrong date.
export function formatDetectedDate(iso: string, locale: Locale): string {
  const date = new Date(`${iso}T00:00:00Z`);
  if (
    !ISO_DAY.test(iso) ||
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== iso
  ) {
    throw new RangeError(`Not a YYYY-MM-DD calendar date: "${iso}"`);
  }

  return new Intl.DateTimeFormat(intlLocale[locale], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
    .formatToParts(date)
    .map((part) =>
      // Some ICU builds write "dic." or "sept."; only the month loses its period.
      part.type === 'month' ? part.value.replace(/\.$/, '') : part.value,
    )
    .join('');
}

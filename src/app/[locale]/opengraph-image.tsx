import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hasLocale } from 'next-intl';
import { ImageResponse } from 'next/og';
import { messages } from '@/i18n/messages';
import { routing } from '@/i18n/routing';
import { previewLayout, PREVIEW_FONT, PREVIEW_SIZE } from '@/lib/preview-image';

// Literal, so the metadata scanner can read it without running this module.
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

// Without its own list the route is rendered per request instead of at build.
// There is no per-language alt text: generateImageMetadata would add an id
// segment to the URL and the images would no longer be prerendered, and one
// alt string cannot differ by language.
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

// The unmodified Semibold file fetched into src/fonts before the build. A
// missing file fails the build; the image never falls back to another face.
const chillax = await readFile(
  join(process.cwd(), 'src/fonts/Chillax-Semibold.ttf'),
);

export default async function Image({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    throw new Error(`No preview image for locale "${locale}"`);
  }
  // getTranslations throws inside a route handler, so read the messages directly.
  const { name, headline, tag } = messages[locale].Hero;
  return new ImageResponse(
    previewLayout(
      { name, headline, tag },
      { rings: true, sheen: true, locale },
    ),
    {
      ...PREVIEW_SIZE,
      fonts: [
        { name: PREVIEW_FONT, data: chillax, weight: 600, style: 'normal' },
      ],
    },
  );
}

// Self-hosted fonts. The files are fetched into src/fonts/ before the build
// (scripts/fetch-fonts.mts) and are shipped unchanged: the licence forbids
// subsetting or converting them. Do not import this module from anything the
// unit tests reach, because next/font only works inside the Next compiler.
import localFont from 'next/font/local';

export const chillax = localFont({
  src: '../fonts/Chillax-Semibold.woff2',
  weight: '600',
  display: 'swap',
  adjustFontFallback: 'Arial',
  variable: '--font-head',
});

// The weight range matches the file's real wght axis (300 to 900).
export const satoshi = localFont({
  src: '../fonts/Satoshi-Variable.woff2',
  weight: '300 900',
  display: 'swap',
  adjustFontFallback: 'Arial',
  variable: '--font-body',
});

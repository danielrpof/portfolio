// The layout of the link preview image, as a React element tree. Two renderers
// draw it: next/og at build time (src/app/[locale]/opengraph-image.tsx) and a
// hand-run HTML screenshot (scripts/render-preview-screenshots.mts). Both call
// previewLayout, so the text, boxes and ring geometry cannot drift apart.
//
// Plain createElement, no JSX, and imports of explicit .ts files only, so plain
// Node scripts can load this module. Every string drawn comes from the caller
// (the message files); nothing here is typed as text.
import { createElement, type ReactElement } from 'react';
import { PALETTE } from './palette.ts';
import { splitName } from './split-name.ts';

export type PreviewText = { name: string; headline: string; tag: string };
export type PreviewOptions = {
  // The hero's grooves behind the text. Off when only the ink is measured.
  rings: boolean;
  // The silver-to-rose fade inside the name. Off gives the flat head colour.
  sheen: boolean;
  // Only used to split the name into words; the words do not depend on it.
  locale?: string;
};

export const PREVIEW_SIZE = { width: 1200, height: 630 } as const;
export const PREVIEW_FONT = 'Chillax';

// Boxes are absolute, on the 4px grid. The ink sits a few pixels inside each
// box because of the glyph side bearings, which is what lines the three texts
// up on one optical edge.
export const PREVIEW_BOXES = {
  name: {
    x: 60,
    y: 56,
    w: 1068,
    h: 156,
    fontSize: 148,
    lineHeight: 156,
    letterSpacing: -3,
  },
  headline: {
    x: 68,
    y: 396,
    w: 680,
    h: 104,
    fontSize: 40,
    lineHeight: 52,
    letterSpacing: -0.6,
  },
  tag: {
    x: 72,
    y: 536,
    w: 1056,
    h: 32,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: 0.3,
  },
} as const;

// The hero's rings scaled to this canvas and rounded onto the grid.
export const PREVIEW_RINGS = {
  cx: 1104,
  cy: 100,
  firstRadius: 164,
  step: 36,
  count: 20,
  strokeWidth: 2,
  opacityStep: 0.035,
} as const;

export const PREVIEW_SHEEN = `linear-gradient(180deg, ${PALETTE.text} 0%, ${PALETTE.head} 60%, ${PALETTE.muted} 100%)`;

function ringSvg(): ReactElement {
  const { cx, cy, firstRadius, step, count, strokeWidth, opacityStep } =
    PREVIEW_RINGS;
  const circles = Array.from({ length: count }, (_, i) =>
    createElement('circle', {
      key: i,
      cx,
      cy,
      r: firstRadius + step * i,
      fill: 'none',
      stroke: PALETTE.line,
      strokeWidth,
      strokeOpacity: 1 - opacityStep * i,
    }),
  );
  return createElement(
    'svg',
    {
      key: 'rings',
      width: PREVIEW_SIZE.width,
      height: PREVIEW_SIZE.height,
      viewBox: `0 0 ${PREVIEW_SIZE.width} ${PREVIEW_SIZE.height}`,
      xmlns: 'http://www.w3.org/2000/svg',
      style: { position: 'absolute', left: 0, top: 0 },
    },
    circles,
  );
}

// One absolute text box with a single text child, so it needs no flex display.
function textBox(
  box: { x: number; w: number; h: number } & {
    fontSize: number;
    lineHeight: number;
    letterSpacing: number;
  },
  top: number,
  text: string,
  style: Record<string, string | number>,
): ReactElement {
  return createElement(
    'div',
    {
      key: `${top}`,
      style: {
        position: 'absolute',
        left: box.x,
        top,
        width: box.w,
        height: box.h,
        fontFamily: PREVIEW_FONT,
        fontWeight: 600,
        fontSize: box.fontSize,
        lineHeight: `${box.lineHeight}px`,
        letterSpacing: box.letterSpacing,
        ...style,
      },
    },
    text,
  );
}

export function previewLayout(
  { name, headline, tag }: PreviewText,
  { rings, sheen, locale = 'en' }: PreviewOptions,
): ReactElement {
  const nameStyle: Record<string, string | number> = sheen
    ? {
        whiteSpace: 'nowrap',
        backgroundImage: PREVIEW_SHEEN,
        backgroundClip: 'text',
        color: 'transparent',
      }
    : { whiteSpace: 'nowrap', color: PALETTE.head };

  const nameWords = splitName(name, locale).map((word, index) =>
    textBox(
      PREVIEW_BOXES.name,
      PREVIEW_BOXES.name.y + PREVIEW_BOXES.name.lineHeight * index,
      word.text,
      nameStyle,
    ),
  );

  const children = [
    ...(rings ? [ringSvg()] : []),
    ...nameWords,
    textBox(PREVIEW_BOXES.headline, PREVIEW_BOXES.headline.y, headline, {
      color: PALETTE.head,
    }),
    textBox(PREVIEW_BOXES.tag, PREVIEW_BOXES.tag.y, tag, {
      whiteSpace: 'nowrap',
      color: PALETTE.muted,
    }),
  ];

  return createElement(
    'div',
    {
      style: {
        display: 'flex',
        position: 'relative',
        width: PREVIEW_SIZE.width,
        height: PREVIEW_SIZE.height,
        background: PALETTE.bg,
      },
    },
    children,
  );
}

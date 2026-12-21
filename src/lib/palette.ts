// The palette as hex values, for the places that cannot read CSS variables: the
// preview image and the icon script. tokens.css is the source; the tokens test
// keeps the two equal. This module imports nothing so plain Node can load it.
export const PALETTE = {
  bg: '#2b0f16',
  surface: '#44161f',
  line: '#5a2330',
  head: '#d7dbe2',
  text: '#ece3de',
  muted: '#b88a92',
  hi: '#ffd60a',
} as const;

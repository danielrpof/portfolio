// CSS Modules overrides for the standard config (camelCase classes, :global,
// :local and composes). stylelint-config-css-modules is not used: its peer
// range stops below this Stylelint major.
const config = {
  extends: ['stylelint-config-standard'],
  plugins: ['stylelint-high-performance-animation'],
  rules: {
    'selector-class-pattern': ['^[a-z][a-zA-Z0-9]*$'],
    'selector-pseudo-class-no-unknown': [
      true,
      { ignorePseudoClasses: ['global', 'local'] },
    ],
    'property-no-unknown': [true, { ignoreProperties: ['composes'] }],

    // Animation stays on the compositor: transitions and keyframes may only
    // touch transform and opacity, so motion never triggers layout or paint.
    'plugin/no-low-performance-animation-properties': true,

    // The palette lives once, in src/app/tokens.css; a hex anywhere else
    // would let two files disagree on a colour.
    'color-no-hex': true,

    // One breakpoint (860px) and the two accessibility/input queries; any
    // other media feature is rejected. The name list is needed because the
    // value list alone does not block features it does not mention.
    'media-feature-name-allowed-list': [
      'min-width',
      'prefers-reduced-motion',
      'hover',
    ],
    'media-feature-name-value-allowed-list': {
      'min-width': ['860px'],
      'prefers-reduced-motion': ['reduce', 'no-preference'],
      hover: ['hover'],
    },

    // Prefix notation (min-width) is the only form the allow-lists above can
    // match; range notation (width >= 860px) would bypass them.
    'media-feature-range-notation': 'prefix',
  },
  overrides: [
    {
      // Stylelint cannot scope a rule to one block, so the whole file is
      // exempt from color-no-hex. tests/css-gates.test.ts narrows the
      // exemption to the single top-level :root block.
      files: ['src/app/tokens.css'],
      rules: { 'color-no-hex': null },
    },
  ],
};

export default config;

// CSS Modules overrides for the standard config (camelCase classes, :global,
// :local and composes). stylelint-config-css-modules is not used: its peer
// range stops below this Stylelint major.
const config = {
  extends: ['stylelint-config-standard'],
  rules: {
    'selector-class-pattern': ['^[a-z][a-zA-Z0-9]*$'],
    'selector-pseudo-class-no-unknown': [
      true,
      { ignorePseudoClasses: ['global', 'local'] },
    ],
    'property-no-unknown': [true, { ignoreProperties: ['composes'] }],
  },
};

export default config;

// Lighthouse gates for /en and /es: mobile preset, median of 3 runs, run against
// `pnpm start` on the production build. Performance and Accessibility must stay at
// 0.95 or above on both URLs. Best Practices and SEO only warn (the pre-launch
// noindex fails the SEO crawlability audit by design).
module.exports = {
  ci: {
    collect: {
      startServerCommand: 'pnpm start',
      startServerReadyTimeout: 30000,
      url: ['http://localhost:3000/en', 'http://localhost:3000/es'],
      numberOfRuns: 3,
      settings: { chromeFlags: '--no-sandbox' },
    },
    assert: {
      // The default is the best run of N, which would let one lucky run pass.
      aggregationMethod: 'median',
      assertions: {
        'categories:performance': ['error', { minScore: 0.95 }],
        'categories:accessibility': ['error', { minScore: 0.95 }],
        'categories:best-practices': ['warn', { minScore: 0.9 }],
        'categories:seo': ['warn', { minScore: 0.9 }],
      },
    },
    upload: { target: 'filesystem', outputDir: '.lighthouseci/reports' },
  },
};

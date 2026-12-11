// Lighthouse gates for every page in the shared page list (pages.json): mobile
// preset, median of 3 runs, run against `pnpm start` on the production build.
// Performance must stay at 0.95 or above on every URL. Accessibility must be a
// perfect 1: Lighthouse rounds category scores to two decimals, so at 0.95 a
// single failing audit such as color-contrast (0.9545 rounds to 0.95) would
// still pass. Best Practices and SEO only warn (the pre-launch noindex fails the
// SEO crawlability audit by design).
//
// Budget baseline, measured 2026-12-04.
// Source: GitHub Actions runner (ubuntu-latest), CI run
// https://github.com/danielrpof/portfolio/actions/runs/47440129403
// Median of 3 runs per URL (mobile preset):
//   /en  script transfer 157695 bytes, CLS 0, TBT 59 ms, LCP 916 ms
//   /es  script transfer 157695 bytes, CLS 0, TBT 59 ms, LCP 910 ms
// Script budget = largest per-URL median + 40960 bytes (40 KB) = 198655 bytes,
// asserted separately for each URL. CLS, TBT and LCP budgets are 0.05, 150 ms and
// 2000 ms: each leaves more than 30% headroom over the worse URL's median.
// Raise these numbers only in a dedicated PR that edits this file and explains the
// new baseline.

// ESLint forbids require() here, so the page list is read with the built-in
// module loader.
const fs = process.getBuiltinModule('node:fs');
const path = process.getBuiltinModule('node:path');

const pages = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'pages.json'), 'utf8'),
);

module.exports = {
  ci: {
    collect: {
      startServerCommand: 'pnpm start',
      startServerReadyTimeout: 30000,
      url: pages.map((page) => 'http://localhost:3000' + page),
      numberOfRuns: 3,
      settings: { chromeFlags: '--no-sandbox' },
    },
    assert: {
      // The default is the best run of N, which would let one lucky run pass.
      aggregationMethod: 'median',
      assertions: {
        'categories:performance': ['error', { minScore: 0.95 }],
        'categories:accessibility': ['error', { minScore: 1 }],
        'categories:best-practices': ['warn', { minScore: 0.9 }],
        'categories:seo': ['warn', { minScore: 0.9 }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.05 }],
        'total-blocking-time': ['error', { maxNumericValue: 150 }],
        'largest-contentful-paint': ['error', { maxNumericValue: 2000 }],
        'resource-summary:script:size': ['error', { maxNumericValue: 198655 }],
      },
    },
    upload: { target: 'filesystem', outputDir: '.lighthouseci/reports' },
  },
};

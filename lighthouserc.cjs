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
//
// The production audit sets LHCI_BASE_URL. Lighthouse then starts no server and
// audits that origin: every page in pages.json plus the 404 page in both
// languages, with the same gates. Two things differ, both on purpose. Lighthouse
// is told to score a page that answers an error status, so the 404 can be
// scored at all; every page in pages.json then has to answer a good status
// itself, so a broken page still fails. And the 404 is not asserted for SEO or
// Best Practices, because its error status and noindex are what it is meant to
// have. Without LHCI_BASE_URL nothing below changes.

// ESLint forbids require() here, so the page list is read with the built-in
// module loader.
const fs = process.getBuiltinModule('node:fs');
const path = process.getBuiltinModule('node:path');

const pages = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'pages.json'), 'utf8'),
);

// Not in pages.json: they answer 404 and are only audited on a live origin.
const notFoundPaths = [
  '/en/this-page-does-not-exist',
  '/es/esta-pagina-no-existe',
];

const assertions = {
  'categories:performance': ['error', { minScore: 0.95 }],
  'categories:accessibility': ['error', { minScore: 1 }],
  'categories:best-practices': ['warn', { minScore: 0.9 }],
  'categories:seo': ['warn', { minScore: 0.9 }],
  'cumulative-layout-shift': ['error', { maxNumericValue: 0.05 }],
  'total-blocking-time': ['error', { maxNumericValue: 150 }],
  'largest-contentful-paint': ['error', { maxNumericValue: 2000 }],
  'resource-summary:script:size': ['error', { maxNumericValue: 198655 }],
};

// What the 404 is meant to fail: an error status and a noindex.
const notAssertedOnNotFound = ['categories:seo', 'categories:best-practices'];

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Anchored, so one URL can never match another entry by containing its text.
const exactUrls = (urls) => `^(${urls.map(escapeRegExp).join('|')})$`;

function localConfig() {
  return {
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
      assertions,
    },
  };
}

function remoteConfig(baseUrl) {
  const origin = baseUrl.replace(/\/$/, '');
  const pageUrls = pages.map((page) => origin + page);
  const notFoundUrls = notFoundPaths.map(
    (notFoundPath) => origin + notFoundPath,
  );

  return {
    collect: {
      url: [...pageUrls, ...notFoundUrls],
      numberOfRuns: 3,
      settings: { chromeFlags: '--no-sandbox', ignoreStatusCode: true },
    },
    assert: {
      // A matrix cannot be combined with top-level assertions or an aggregation
      // method, so each entry carries its own median.
      assertMatrix: [
        {
          matchingUrlPattern: exactUrls(pageUrls),
          aggregationMethod: 'median',
          assertions: {
            ...assertions,
            'http-status-code': ['error', { minScore: 1 }],
          },
        },
        {
          matchingUrlPattern: exactUrls(notFoundUrls),
          aggregationMethod: 'median',
          assertions: Object.fromEntries(
            Object.entries(assertions).filter(
              ([key]) => !notAssertedOnNotFound.includes(key),
            ),
          ),
        },
      ],
    },
  };
}

const baseUrl = process.env.LHCI_BASE_URL;
const { collect, assert } = baseUrl ? remoteConfig(baseUrl) : localConfig();

module.exports = {
  ci: {
    collect,
    assert,
    upload: { target: 'filesystem', outputDir: '.lighthouseci/reports' },
  },
};

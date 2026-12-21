// @vitest-environment node
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import pages from '../pages.json';

const require = createRequire(import.meta.url);
const configPath = fileURLToPath(
  new URL('../lighthouserc.cjs', import.meta.url),
);

type Assertions = Record<string, unknown>;
type Entry = {
  matchingUrlPattern: string;
  aggregationMethod?: string;
  assertions: Assertions;
};
type Config = {
  collect: {
    startServerCommand?: string;
    startServerReadyTimeout?: number;
    url: string[];
    numberOfRuns: number;
    settings: { chromeFlags?: string; ignoreStatusCode?: boolean };
  };
  assert: {
    aggregationMethod?: string;
    assertions?: Assertions;
    assertMatrix?: Entry[];
  };
};

// Loads the CommonJS config fresh for one value of LHCI_BASE_URL, then puts the
// environment back so no other test sees the value.
function load(baseUrl?: string): Config {
  const saved = process.env.LHCI_BASE_URL;
  if (baseUrl === undefined) delete process.env.LHCI_BASE_URL;
  else process.env.LHCI_BASE_URL = baseUrl;
  delete require.cache[configPath];
  try {
    return require(configPath).ci as Config;
  } finally {
    delete require.cache[configPath];
    if (saved === undefined) delete process.env.LHCI_BASE_URL;
    else process.env.LHCI_BASE_URL = saved;
  }
}

const BASE = 'https://example.test';
const NOT_FOUND = ['/en/this-page-does-not-exist', '/es/esta-pagina-no-existe'];

const local = load();
const remote = load(`${BASE}/`);
const [pageEntry, notFoundEntry] = remote.assert.assertMatrix ?? [];

describe('the Lighthouse config without a base URL', () => {
  it('starts the local server and audits each page on localhost', () => {
    expect(local.collect.startServerCommand).toBe('pnpm start');
    expect(local.collect.url).toEqual(
      pages.map((page) => `http://localhost:3000${page}`),
    );
  });

  it('asserts the median of the runs with one shared set of assertions', () => {
    expect(local.assert.aggregationMethod).toBe('median');
    expect(Object.keys(local.assert.assertions ?? {}).length).toBeGreaterThan(
      0,
    );
    expect(local.assert.assertMatrix).toBeUndefined();
  });

  it('refuses an error status, as it always did', () => {
    expect(local.collect.settings.ignoreStatusCode).toBeUndefined();
  });

  it('treats an empty base URL as no base URL', () => {
    const empty = load('');
    expect(empty.collect.startServerCommand).toBe('pnpm start');
    expect(empty.collect.url).toEqual(local.collect.url);
  });
});

describe('the Lighthouse config with a base URL', () => {
  it('starts no server', () => {
    expect(remote.collect.startServerCommand).toBeUndefined();
    expect(remote.collect.startServerReadyTimeout).toBeUndefined();
  });

  it('audits every page, then the 404 in both languages, on the base URL', () => {
    expect(remote.collect.url).toEqual([
      ...pages.map((page) => `${BASE}${page}`),
      ...NOT_FOUND.map((path) => `${BASE}${path}`),
    ]);
  });

  it('keeps the 404 paths out of the shared page list', () => {
    for (const path of NOT_FOUND) expect(pages).not.toContain(path);
  });

  it('strips exactly one trailing slash from the base URL', () => {
    expect(load(BASE).collect.url).toEqual(remote.collect.url);
    expect(load(`${BASE}//`).collect.url[0]).toBe(`${BASE}//en`);
  });

  it('keeps the number of runs and the browser flags', () => {
    expect(remote.collect.numberOfRuns).toBe(local.collect.numberOfRuns);
    expect(remote.collect.settings.chromeFlags).toBe(
      local.collect.settings.chromeFlags,
    );
  });

  it('lets Lighthouse score a page that answers an error status', () => {
    expect(remote.collect.settings.ignoreStatusCode).toBe(true);
  });

  it('asserts only through a matrix of two entries, each on the median', () => {
    expect(remote.assert.assertions).toBeUndefined();
    expect(remote.assert.aggregationMethod).toBeUndefined();
    expect(remote.assert.assertMatrix).toHaveLength(2);
    expect(pageEntry.aggregationMethod).toBe('median');
    expect(notFoundEntry.aggregationMethod).toBe('median');
  });

  it('gives every page the shared assertions plus a passing status code', () => {
    expect(pageEntry.assertions).toEqual({
      ...local.assert.assertions,
      'http-status-code': ['error', { minScore: 1 }],
    });
  });

  it('gives the 404 the shared assertions without SEO and Best Practices', () => {
    const shared = local.assert.assertions ?? {};
    const expected = { ...shared };
    delete expected['categories:seo'];
    delete expected['categories:best-practices'];
    expect(notFoundEntry.assertions).toEqual(expected);
    expect(Object.keys(shared)).toContain('categories:seo');
    expect(Object.keys(shared)).toContain('categories:best-practices');
    expect(notFoundEntry.assertions).not.toHaveProperty('http-status-code');
  });

  it('matches every collected URL with exactly one entry', () => {
    for (const url of remote.collect.url) {
      const matches = (remote.assert.assertMatrix ?? []).filter((entry) =>
        new RegExp(entry.matchingUrlPattern).test(url),
      );
      expect(matches, url).toHaveLength(1);
    }
  });

  it('sends each page to the page entry and each 404 to the 404 entry', () => {
    const pagePattern = new RegExp(pageEntry.matchingUrlPattern);
    const notFoundPattern = new RegExp(notFoundEntry.matchingUrlPattern);
    for (const page of pages) {
      expect(pagePattern.test(`${BASE}${page}`), page).toBe(true);
      expect(notFoundPattern.test(`${BASE}${page}`), page).toBe(false);
    }
    for (const path of NOT_FOUND) {
      expect(pagePattern.test(`${BASE}${path}`), path).toBe(false);
      expect(notFoundPattern.test(`${BASE}${path}`), path).toBe(true);
    }
  });

  it('anchors the patterns and escapes the host, so other URLs do not match', () => {
    const pagePattern = new RegExp(pageEntry.matchingUrlPattern);
    expect(pagePattern.test('https://exampleXtest/en')).toBe(false);
    expect(pagePattern.test(`${BASE}/en/extra`)).toBe(false);
    expect(pagePattern.test(`${BASE}.evil.test/en`)).toBe(false);
    expect(pagePattern.test(`https://other.test/?u=${BASE}/en`)).toBe(false);
  });
});

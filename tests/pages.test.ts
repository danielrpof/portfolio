// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { routing } from '@/i18n/routing';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const localeDir = path.join(repoRoot, 'src', 'app', '[locale]');

// The public path of every page file under the locale folder, once per locale.
// Parallel-route slots (`@name`) render inside another page and have no URL of
// their own; route groups (`(name)`) do not appear in the URL.
export function routesFromFiles(
  relativePaths: string[],
  locales: readonly string[],
): string[] {
  const routes = new Set<string>();
  for (const file of relativePaths) {
    const segments = file.split(/[\\/]/);
    if (segments.pop() !== 'page.tsx') continue;
    if (segments.some((segment) => segment.startsWith('@'))) continue;
    const urlSegments = segments.filter(
      (segment) => !(segment.startsWith('(') && segment.endsWith(')')),
    );
    for (const locale of locales) {
      routes.add(['', locale, ...urlSegments].join('/'));
    }
  }
  return [...routes].sort();
}

describe('routesFromFiles', () => {
  const locales = ['en', 'es'];

  it('prefixes every page with every locale', () => {
    expect(
      routesFromFiles(['page.tsx', 'projects/drop-tracker/page.tsx'], locales),
    ).toEqual([
      '/en',
      '/en/projects/drop-tracker',
      '/es',
      '/es/projects/drop-tracker',
    ]);
  });

  it('skips parallel-route slots and files that are not pages', () => {
    expect(
      routesFromFiles(
        ['page.tsx', '@nowbar/page.tsx', 'layout.tsx', 'x/page.module.css'],
        locales,
      ),
    ).toEqual(['/en', '/es']);
  });

  it('drops route groups from the path', () => {
    expect(routesFromFiles(['(site)/about/page.tsx'], ['en'])).toEqual([
      '/en/about',
    ]);
  });

  it('reads Windows separators', () => {
    expect(routesFromFiles(['projects\\x\\page.tsx'], ['en'])).toEqual([
      '/en/projects/x',
    ]);
  });
});

function compare(found: string[], listed: string[]) {
  return {
    missing: found.filter((route) => !listed.includes(route)),
    orphans: listed.filter((route) => !found.includes(route)),
  };
}

describe('comparison', () => {
  it('reports a page that has no entry and an entry that has no page', () => {
    expect(compare(['/en', '/en/a'], ['/en', '/en/b'])).toEqual({
      missing: ['/en/a'],
      orphans: ['/en/b'],
    });
  });

  it('reports nothing when the sets are equal', () => {
    expect(compare(['/en', '/es'], ['/es', '/en'])).toEqual({
      missing: [],
      orphans: [],
    });
  });
});

describe('page list', () => {
  const listed: string[] = JSON.parse(
    readFileSync(path.join(repoRoot, 'pages.json'), 'utf8'),
  );
  const found = routesFromFiles(
    readdirSync(localeDir, { recursive: true, encoding: 'utf8' }),
    routing.locales,
  );

  it('finds pages on the real tree', () => {
    expect(found.length).toBeGreaterThan(0);
  });

  it('names every page under the locale folder and has no entry without a page', () => {
    expect(compare(found, listed)).toEqual({ missing: [], orphans: [] });
  });

  it('lists each page once', () => {
    expect(new Set(listed).size).toBe(listed.length);
  });
});

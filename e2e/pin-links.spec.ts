import { expect, test } from '@playwright/test';
import pages from '../pages.json';
import { classifyHref, type HrefClass } from '../src/lib/proof-links.ts';

type Counts = Record<HrefClass, number>;

// What each kind of page must link to, by class. Local and CI builds know no
// deployed commit, so the footer shows no commit link; a production build adds
// one, which is allowed but not required.
//
// Home pages:
//   pinned    14 skill links + 2 How I work links (CI quality gates, design records)
//   pull      1: How I work point i
//   repo-root 2: the drop-tracker section and the go-automation-runner card
// Case study stubs:
//   repo-root 1: the repository link; nothing else points into the three repos
// The profile links in the hero and the footer are 'outside': they name no repo.
const expected = {
  home: { pinned: 16, pull: 1, 'repo-root': 2 },
  stub: { pinned: 0, pull: 0, 'repo-root': 1 },
} as const;

const isHome = (url: string) => /^\/(en|es)$/.test(url);

for (const url of pages) {
  test(`every link on ${url} is pinned, a repo root, a pull request or outside the three repos`, async ({
    page,
  }) => {
    await page.goto(url);

    const hrefs = await page.$$eval('a[href]', (anchors) =>
      anchors.map((anchor) => (anchor as HTMLAnchorElement).href),
    );

    const counts: Counts = {
      pinned: 0,
      'repo-root': 0,
      pull: 0,
      commit: 0,
      outside: 0,
      violation: 0,
    };
    const violations: string[] = [];
    for (const href of hrefs) {
      const kind = classifyHref(href);
      counts[kind] += 1;
      if (kind === 'violation') violations.push(href);
    }

    expect(violations, 'links that are not pinned').toEqual([]);

    const want = isHome(url) ? expected.home : expected.stub;
    expect({
      pinned: counts.pinned,
      pull: counts.pull,
      'repo-root': counts['repo-root'],
    }).toEqual(want);
    expect(counts.commit).toBeLessThanOrEqual(1);

    test.info().annotations.push({
      type: 'link counts',
      description: `${url}: ${JSON.stringify(counts)}`,
    });
  });
}

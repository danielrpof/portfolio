import { expect, test, type Locator, type Page } from '@playwright/test';
import en from '../src/messages/en.json';
import es from '../src/messages/es.json';
import { deluxeNotification } from '../src/lib/deluxe-notification';
import { classifyHref } from '../src/lib/proof-links.ts';
import { sections } from '../src/lib/sections';
import pages from '../pages.json';

const messages = { en, es };
const locales = ['en', 'es'] as const;

// What the How I work copy must never say: a review, an approval, a blocked
// merge, or a count of checks or jobs the proof does not show.
const enClaim =
  /\b(review\w*|approv\w*|peer|sign-?off|block\w*|cannot merge|can't merge|required)\b|\b\d+\s+(checks?|jobs?)\b/i;
const esClaim =
  /\b(revis\w*|aprob\w*|pares|bloque\w*|no se puede fusionar|obligatori\w*)\b|\b\d+\s+(comprobaciones|verificaciones|checks?|jobs?|trabajos)\b/i;

// Starts playback the way a press would, without waiting on the promise: it
// stays pending when the clip never loads.
const startPlayback = (video: Locator) =>
  video.evaluate((el: HTMLVideoElement) => {
    el.play().catch(() => undefined);
  });

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

for (const locale of locales) {
  const m = messages[locale];
  const stub = `/${locale}/projects/drop-tracker`;

  test.describe(`stub on ${stub}`, () => {
    test('has the only h1, a back link home, the marked paragraph and the repository link', async ({
      page,
    }) => {
      await page.goto(stub);
      const main = page.locator('main#main');

      const h1 = page.getByRole('heading', { level: 1 });
      await expect(h1).toHaveCount(1);
      await expect(h1).toHaveText(m.CaseStudy.title);

      const back = main.getByRole('link', { name: m.CaseStudy.back });
      await expect(back).toHaveAttribute('href', `/${locale}`);
      await expect(back).not.toHaveAttribute('target', /.*/);

      const paragraph = main.locator('p[data-placeholder]');
      await expect(paragraph).toHaveCount(1);
      await expect(paragraph).toHaveText(m.CaseStudy.body);

      await expect(page).toHaveTitle(m.CaseStudy.metaTitle);
    });

    test('opens the repository in a new tab and says so in the link name', async ({
      page,
    }) => {
      await page.goto(stub);
      const repo = page.locator('main#main a[target="_blank"]');

      await expect(repo).toHaveCount(1);
      await expect(repo).toHaveAttribute(
        'href',
        'https://github.com/danielrpof/drop-tracker',
      );
      await expect(repo).toHaveAttribute('rel', /noopener/);
      await expect(repo).toHaveAccessibleName(
        new RegExp(
          `^${escapeRegExp(m.CaseStudy.repo)}.*${escapeRegExp(m.Proof.newTab)}$`,
        ),
      );
      await expect(repo).toHaveAccessibleName(
        `${m.CaseStudy.repo}${m.Proof.repoAt.replace('{repo}', 'drop-tracker')} ${m.Proof.newTab}`,
      );
    });

    test('does not scroll sideways at 320px', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto(stub);

      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });

  test.describe(`drop-tracker on /${locale}`, () => {
    const section = '#drop-tracker';
    const tags = [
      'React',
      'TypeScript',
      'Go',
      'PostgreSQL',
      'Docker',
      'GitHub Actions',
      'Terraform',
      'Azure',
    ];

    test('opens with the problem line as its intro', async ({ page }) => {
      await page.goto(`/${locale}`);
      await expect(page.locator(`${section} [data-entrance-intro]`)).toHaveText(
        m.Sections.dropTracker.intro,
      );
    });

    test('lists five layers, the last one the dashed deployment row', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const list = page.getByRole('list', { name: m.DropTracker.layersLabel });
      const rows = list.getByRole('listitem');
      await expect(rows).toHaveCount(5);

      const l = m.DropTracker.layers;
      const roles = [
        l.interface,
        l.api,
        l.data,
        l.notifications,
        l.shippedWith,
      ];
      for (const [i, role] of roles.entries()) {
        await expect(rows.nth(i)).toContainText(role);
      }

      const borders = await rows.evaluateAll((items) =>
        items.map((item) => getComputedStyle(item).borderStyle),
      );
      expect(borders.slice(0, 4).every((style) => style !== 'dashed')).toBe(
        true,
      );
      expect(borders[4]).toBe('dashed');
    });

    test('lists the eight technologies, then the two links', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const items = page
        .locator(section)
        .getByRole('list', { name: m.DropTracker.tagsLabel })
        .getByRole('listitem');
      await expect(items).toHaveText(tags);

      const caseStudy = page
        .locator(section)
        .getByRole('link', { name: m.DropTracker.caseStudy });
      await expect(caseStudy).toHaveAttribute(
        'href',
        `/${locale}/projects/drop-tracker`,
      );
      await expect(caseStudy).not.toHaveAttribute('target', /.*/);

      const repo = page.locator(`${section} a[target="_blank"]`);
      await expect(repo).toHaveCount(1);
      await expect(repo).toHaveAttribute(
        'href',
        'https://github.com/danielrpof/drop-tracker',
      );
      await expect(repo).toHaveAttribute('rel', /noopener/);
      await expect(repo).toHaveAccessibleName(
        new RegExp(
          `^${escapeRegExp(m.DropTracker.repo)}.*${escapeRegExp(m.Proof.newTab)}$`,
        ),
      );
      await expect(repo).toHaveAccessibleName(
        `${m.DropTracker.repo}${m.Proof.repoAt.replace('{repo}', 'drop-tracker')} ${m.Proof.newTab}`,
      );
    });

    for (const width of [320, 860]) {
      test(`does not scroll sideways at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/${locale}`);

        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);

        // A row that grew sideways instead of wrapping would not show on the
        // page when the section clips it, so each row is measured too.
        const rows = page
          .getByRole('list', { name: m.DropTracker.layersLabel })
          .getByRole('listitem');
        await expect(rows).toHaveCount(5);
        const clipped = await rows.evaluateAll((items) =>
          items.map((item) => item.scrollWidth - item.clientWidth),
        );
        for (const extra of clipped) expect(extra).toBeLessThanOrEqual(0);
      });
    }
  });

  test.describe(`notification on /${locale}`, () => {
    const card = (page: Page) =>
      page.getByRole('article', { name: m.Notification.labels.deluxe_change });

    test('is a text-only alert with its own accessible name', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const article = card(page);
      await expect(article).toHaveCount(1);
      await expect(article).toBeAttached();
      expect(m.Notification.labels.deluxe_change).not.toBe(
        m.Notification.labels.guest_feature,
      );

      const hero = page.getByRole('article', {
        name: m.Notification.labels.guest_feature,
      });
      await expect(hero).toHaveCount(1);
      expect(
        await hero.evaluate((el) => el.closest('#drop-tracker')),
      ).toBeNull();
      expect(
        await article.evaluate((el) => el.closest('#drop-tracker') !== null),
      ).toBe(true);

      await expect(article.locator('img, picture, svg')).toHaveCount(0);
      await expect(article.locator('[role="status"], [aria-live]')).toHaveCount(
        0,
      );
      await expect(article.locator('[data-needle-last]')).toHaveCount(0);
    });

    test('lists Artist, Tracks and Type with the real values', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const article = card(page);

      await expect(article.locator('dt')).toHaveText([
        m.Notification.artist,
        m.Notification.tracks,
        m.Notification.type,
      ]);
      const tracks = locale === 'en' ? '16 → 18 tracks' : '16 → 18 canciones';
      await expect(article.locator('dd')).toHaveText([
        deluxeNotification.artist,
        tracks,
        m.Notification.types.deluxe_change,
      ]);
      await expect(article.locator('> p').first()).toContainText(
        deluxeNotification.title,
      );
      await expect(article.locator('> p')).toHaveCount(2);
    });

    test('marks the card as a placeholder exactly when the data says so', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const article = card(page);
      if (deluxeNotification.placeholder) {
        await expect(article).toHaveAttribute('data-placeholder', '');
      } else {
        await expect(article).not.toHaveAttribute('data-placeholder', /.*/);
      }
    });

    test('sets the arrow in the body font', async ({ page }) => {
      await page.goto(`/${locale}`);
      await page.evaluate(() => document.fonts.ready);

      const fonts = await card(page).evaluate((article) => {
        const dd = [...article.querySelectorAll('dd')].find((el) =>
          (el.textContent ?? '').includes('→'),
        );
        return {
          found: dd !== undefined,
          dd: dd ? getComputedStyle(dd).fontFamily : '',
          body: getComputedStyle(document.body).fontFamily,
        };
      });
      expect(fonts.found).toBe(true);
      expect(fonts.dd).toBe(fonts.body);
      expect(fonts.dd.toLowerCase()).toContain('satoshi');
    });

    for (const width of [390, 1280]) {
      test(`keeps the card inside itself at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/${locale}`);

        const fit = await card(page).evaluate((article) => ({
          card: article.scrollWidth - article.clientWidth,
          page:
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        }));
        expect(fit.card).toBeLessThanOrEqual(0);
        expect(fit.page).toBeLessThanOrEqual(0);
      });
    }
  });

  test.describe(`demo video on /${locale}`, () => {
    const video = (page: Page) => page.locator('#drop-tracker video');

    test('has no poster in the server HTML', async ({ request }) => {
      const html = await (await request.get(`/${locale}`)).text();
      const tags = html.match(/<video\b[^>]*>/g) ?? [];
      expect(tags).toHaveLength(1);
      expect(tags[0]).not.toMatch(/\bposter=/);
      expect(html).toContain('/placeholders/demo.webm');
    });

    test('sets an optimised poster near the viewport and the image answers', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await expect(video(page)).not.toHaveAttribute('poster', /.*/);

      await video(page).scrollIntoViewIfNeeded();
      await expect(video(page)).toHaveAttribute('poster', /^\/_next\/image/);

      const poster = await video(page).getAttribute('poster');
      const response = await page.request.get(poster ?? '');
      expect(response.status()).toBe(200);
    });

    test('is a native click-to-play player with its own name', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const el = video(page);
      await expect(el).toHaveCount(1);
      await expect(el).toHaveAttribute('controls', '');
      await expect(el).toHaveAttribute('preload', 'none');
      await expect(el).toHaveAttribute('title', m.DropTracker.videoTitle);
      await expect(el).toHaveAttribute('data-placeholder', '');
      for (const name of ['autoplay', 'loop', 'muted']) {
        await expect(el).not.toHaveAttribute(name, /.*/);
      }
      const source = el.locator('source');
      await expect(source).toHaveAttribute('src', '/placeholders/demo.webm');
      await expect(source).toHaveAttribute('type', 'video/webm');
      expect(await el.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    });

    test('reserves a 16 to 9 box on the surface colour before playback', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const style = await video(page).evaluate((v) => {
        const cs = getComputedStyle(v);
        return {
          ratio: cs.aspectRatio,
          background: cs.backgroundColor,
          surface: getComputedStyle(document.documentElement)
            .getPropertyValue('--surface')
            .trim(),
        };
      });
      expect(style.ratio).toBe('16 / 9');
      const probe = await page.evaluate((surface) => {
        const el = document.createElement('div');
        el.style.background = surface;
        document.body.append(el);
        const color = getComputedStyle(el).backgroundColor;
        el.remove();
        return color;
      }, style.surface);
      expect(style.background).toBe(probe);
    });

    test('shows the placeholder label until the clip plays', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const label = page
        .locator('#drop-tracker')
        .getByText(m.DropTracker.posterLabel, { exact: true });
      await expect(label).toBeVisible();
      expect(
        await label.evaluate((el) => getComputedStyle(el).pointerEvents),
      ).toBe('none');

      await video(page).scrollIntoViewIfNeeded();
      await startPlayback(video(page));
      await expect(label).toBeHidden();
    });

    test('says so in text when the clip cannot load', async ({ page }) => {
      await page.route('**/placeholders/demo.webm', (route) => route.abort());
      await page.goto(`/${locale}`);
      const status = page.locator('#drop-tracker [role="status"]');
      // In the page from the start, so the text is announced when it arrives,
      // but it draws nothing while it is empty.
      await expect(status).toBeAttached();
      await expect(status).toHaveText('');
      await expect(status).toBeHidden();

      await video(page).scrollIntoViewIfNeeded();
      await startPlayback(video(page));
      await expect(status).toHaveText(m.DropTracker.videoError);
      await expect(status).toBeVisible();
      await expect(page.locator('#drop-tracker summary')).toHaveText(
        m.DropTracker.descriptionSummary,
      );
    });
  });

  test.describe(`description on /${locale}`, () => {
    test('is closed, opens with Enter and keeps a 44px row', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const details = page.locator('#drop-tracker details');
      const summary = details.locator('summary');
      await expect(details).toHaveAttribute('data-placeholder', '');
      await expect(details).not.toHaveAttribute('open', /.*/);
      await expect(summary).toHaveText(m.DropTracker.descriptionSummary);

      const box = await summary.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

      await summary.focus();
      await page.keyboard.press('Enter');
      await expect(details).toHaveAttribute('open', '');
      await expect(details.locator('p')).toHaveText(m.DropTracker.description);
    });
  });

  test.describe(`screenshots on /${locale}`, () => {
    test('are two lazy placeholders through the image optimiser', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const items = page.locator('#drop-tracker ul > li[data-placeholder]');
      await expect(items).toHaveCount(2);

      const images = items.locator('img');
      await expect(images).toHaveCount(2);
      for (const i of [0, 1]) {
        const image = images.nth(i);
        await expect(image).toHaveAttribute('loading', 'lazy');
        await expect(image).toHaveAttribute('width', '800');
        await expect(image).toHaveAttribute('height', '600');
        await expect(image).toHaveAttribute('src', /^\/_next\/image/);
        await expect(image).not.toHaveAttribute('fetchpriority', 'high');
      }
      await expect(images.nth(0)).toHaveAttribute(
        'alt',
        m.DropTracker.watchlistAlt,
      );
      await expect(images.nth(1)).toHaveAttribute(
        'alt',
        m.DropTracker.historyAlt,
      );
      await expect(items.nth(0)).toContainText(m.DropTracker.watchlistLabel);
      await expect(items.nth(1)).toContainText(m.DropTracker.historyLabel);
    });
  });

  test.describe(`layout of the drop-tracker on /${locale}`, () => {
    const boxes = (page: Page) =>
      page.evaluate(() => {
        const rect = (el: Element | null) => {
          const r = el?.getBoundingClientRect();
          return r
            ? { x: r.x, y: r.y + scrollY, width: r.width, height: r.height }
            : null;
        };
        const root = document.querySelector('#drop-tracker');
        const video = root?.querySelector('video') ?? null;
        const grid = video?.closest('[data-entrance-item]')?.parentElement;
        return {
          columns: grid ? getComputedStyle(grid).gridTemplateColumns : '',
          video: rect(video),
          description: rect(root?.querySelector('details') ?? null),
          notification: rect(root?.querySelector('article') ?? null),
          shots: rect(root?.querySelector('ul > li[data-placeholder]') ?? null),
          shotList: rect(
            root?.querySelector('ul > li[data-placeholder]')?.parentElement ??
              null,
          ),
          diagram: rect(root?.querySelector('ol') ?? null),
          meta: rect(root?.querySelector('ul[aria-label]') ?? null),
        };
      });

    test('uses the video-led grid at 1280px', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`/${locale}`);
      await page.evaluate(() => document.fonts.ready);

      const b = await boxes(page);
      const [left, right] = b.columns.split(' ').map(parseFloat);
      expect(Math.abs(left - 629)).toBeLessThanOrEqual(1);
      expect(Math.abs(right - 419)).toBeLessThanOrEqual(1);
      expect(Math.abs((b.video?.width ?? 0) - 629)).toBeLessThanOrEqual(1);
      expect(Math.abs((b.video?.height ?? 0) - 354)).toBeLessThanOrEqual(1);
      expect(Math.abs((b.shots?.width ?? 0) - 302)).toBeLessThanOrEqual(1);
      expect(Math.abs((b.shots?.height ?? 0) - 227)).toBeLessThanOrEqual(1);

      // Video top left, the diagram beside it, the screenshots and the alert
      // sharing the last row.
      expect(b.diagram?.x ?? 0).toBeGreaterThan(b.video?.x ?? 0);
      expect(b.shotList?.x).toBe(b.video?.x);
      expect(b.notification?.x ?? 0).toBeGreaterThan(b.shotList?.x ?? 0);
      expect(b.shotList?.y ?? 0).toBeGreaterThan(b.video?.y ?? 0);
      expect(
        Math.abs((b.notification?.y ?? 0) - (b.shotList?.y ?? 0)),
      ).toBeLessThanOrEqual(1);
    });

    test('stacks in reading order at 390px', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/${locale}`);
      await page.evaluate(() => document.fonts.ready);

      const b = await boxes(page);
      const order = [
        b.video,
        b.description,
        b.notification,
        b.shotList,
        b.diagram,
        b.meta,
      ].map((box) => box?.y ?? -1);
      expect(order.every((y) => y >= 0)).toBe(true);
      expect(order).toEqual([...order].sort((x, y) => x - y));
      expect(new Set(order).size).toBe(order.length);
      expect(Math.abs((b.shots?.width ?? 0) - 358)).toBeLessThanOrEqual(1);
    });

    for (const width of [320, 390]) {
      test(`does not scroll sideways and keeps the label above the controls at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/${locale}`);
        await page.evaluate(() => document.fonts.ready);

        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);

        const video = await page.locator('#drop-tracker video').boundingBox();
        const label = await page
          .locator('#drop-tracker')
          .getByText(m.DropTracker.posterLabel, { exact: true })
          .boundingBox();
        expect(video).not.toBeNull();
        expect(label).not.toBeNull();
        if (!video || !label) return;
        expect(label.x).toBeGreaterThanOrEqual(video.x);
        expect(label.x + label.width).toBeLessThanOrEqual(
          video.x + video.width,
        );
        // The native controls take roughly the bottom 40px.
        expect(label.y + label.height).toBeLessThanOrEqual(
          video.y + video.height - 40,
        );
      });
    }

    for (const width of [390, 1280]) {
      test(`sets the placeholder words at 14px at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/${locale}`);

        const sizes = await page.evaluate(() => {
          const root = document.querySelector('#drop-tracker');
          const size = (el: Element | null | undefined) =>
            el ? getComputedStyle(el).fontSize : 'missing';
          return [
            size(root?.querySelector('video + span')),
            ...[...(root?.querySelectorAll('li[data-placeholder] span') ?? [])]
              .filter((el) => el.children.length === 0)
              .map(size),
          ];
        });
        expect(sizes).toHaveLength(5);
        for (const size of sizes) expect(size).toBe('14px');
      });
    }
  });

  test.describe(`other projects on /${locale}`, () => {
    const section = '#other-projects';

    test('shows one card for go-automation-runner and no other project', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await expect(page.locator(`${section} [data-entrance-intro]`)).toHaveText(
        m.Sections.otherProjects.intro,
      );

      const cards = page.locator(`${section} ul > li[data-entrance-item]`);
      await expect(cards).toHaveCount(1);

      const name = cards.getByRole('heading', { level: 3 });
      await expect(name).toHaveText('go-automation-runner');
      await expect(name).toHaveAttribute('translate', 'no');
      await expect(cards).toContainText(m.OtherProjects.runner.description);

      const tags = cards
        .getByRole('list', { name: m.DropTracker.tagsLabel })
        .getByRole('listitem');
      await expect(tags).toHaveText([
        'Go',
        'Docker',
        m.OtherProjects.runner.tagRest,
        m.OtherProjects.runner.tagAuth,
      ]);

      const text = (await page.locator('main#main').textContent()) ?? '';
      expect(text.length).toBeGreaterThan(0);
      expect(text).not.toMatch(/nugget/i);
    });

    test('has one repository link at the repo root, with the new-tab hint', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const repo = page.locator(`${section} a`);

      await expect(repo).toHaveCount(1);
      await expect(repo).toHaveAttribute(
        'href',
        'https://github.com/danielrpof/go-automation-runner',
      );
      expect(classifyHref((await repo.getAttribute('href')) ?? '')).toBe(
        'repo-root',
      );
      await expect(repo).toHaveAttribute('target', '_blank');
      await expect(repo).toHaveAttribute('rel', /noopener/);
      await expect(repo).toHaveAccessibleName(
        `${m.OtherProjects.repo}${m.Proof.repoAt.replace('{repo}', 'go-automation-runner')} ${m.Proof.newTab}`,
      );
    });

    test('fills one grid track at 1280px, one column at 390px, and does not scroll sideways at 320px', async ({
      page,
    }) => {
      const measure = () =>
        page.evaluate(() => {
          const grid = document.querySelector('#other-projects ul');
          const card = grid?.querySelector(':scope > li');
          return {
            grid: grid?.getBoundingClientRect().width ?? 0,
            card: card?.getBoundingClientRect().width ?? 0,
            overflow:
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          };
        });

      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`/${locale}`);
      const wide = await measure();
      expect(wide.card).toBeGreaterThan(0);
      expect(wide.card).toBeLessThan(wide.grid / 2);

      await page.setViewportSize({ width: 390, height: 844 });
      const phone = await measure();
      expect(phone.card).toBeGreaterThan(phone.grid - 1);

      await page.setViewportSize({ width: 320, height: 568 });
      expect((await measure()).overflow).toBeLessThanOrEqual(0);
    });
  });

  test.describe(`skills on /${locale}`, () => {
    const section = '#skills';
    const groupNames = [
      m.Skills.groups.frontend,
      m.Skills.groups.backend,
      m.Skills.groups.data,
      m.Skills.groups.cloud,
    ];

    test('shows four groups in order, each a heading followed by a list', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const headings = page.locator(`${section} h3`);
      await expect(headings).toHaveText(groupNames);

      const followedByList = await headings.evaluateAll((items) =>
        items.map((h) => h.nextElementSibling?.tagName),
      );
      expect(followedByList).toEqual(['UL', 'UL', 'UL', 'UL']);

      const counts = await page
        .locator(`${section} ul`)
        .evaluateAll((lists) => lists.map((l) => l.children.length));
      expect(counts).toEqual([4, 3, 3, 4]);
    });

    test('makes every item one pinned link that opens a new tab', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const rows = page.locator(`${section} li`);
      await expect(rows).toHaveCount(14);

      const rowInfo = await rows.evaluateAll((items) =>
        items.map((li) => ({
          anchors: li.querySelectorAll('a').length,
          href: li.querySelector('a')?.getAttribute('href') ?? '',
          target: li.querySelector('a')?.getAttribute('target'),
          rel: li.querySelector('a')?.getAttribute('rel'),
          focusable: li.querySelectorAll(
            'a, button, input, select, textarea, [tabindex]',
          ).length,
        })),
      );
      for (const info of rowInfo) {
        expect(info.anchors).toBe(1);
        expect(info.focusable).toBe(1);
        expect(classifyHref(info.href)).toBe('pinned');
        expect(info.target).toBe('_blank');
        expect(info.rel).toMatch(/noopener/);
      }
      expect(new Set(rowInfo.map((info) => info.href)).size).toBe(14);

      const first = page.locator(`${section} li`).first().getByRole('link');
      await expect(first).toHaveAccessibleName(
        new RegExp(`^React,.*${escapeRegExp(m.Proof.newTab)}$`),
      );
    });

    test('sets two columns below 860px and four from 860px', async ({
      page,
    }) => {
      const columns = () =>
        page
          .locator(`${section} h3`)
          .first()
          .evaluate(
            (h) =>
              getComputedStyle(
                h.parentElement?.parentElement as HTMLElement,
              ).gridTemplateColumns.split(' ').length,
          );

      await page.setViewportSize({ width: 859, height: 800 });
      await page.goto(`/${locale}`);
      expect(await columns()).toBe(2);

      await page.setViewportSize({ width: 860, height: 800 });
      expect(await columns()).toBe(4);
    });

    test('keeps GitHub Actions inside its row at 320px without scrolling sideways', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto(`/${locale}`);

      const row = page.locator(`${section} li`).filter({
        hasText: 'GitHub Actions',
      });
      await expect(row).toHaveCount(1);

      // The label fits on one line in the 132px column today. If a longer
      // label or a larger font ever wraps it, the row must grow with it
      // instead of clipping the text or the arrow.
      const fit = await row.evaluate((li) => {
        const link = li.querySelector('a') as HTMLElement;
        const label = link.firstElementChild as HTMLElement;
        const arrow = label.querySelector('[aria-hidden="true"]');
        return {
          row: li.getBoundingClientRect().height,
          label: label.getBoundingClientRect().height,
          clippedBy: link.scrollWidth - link.clientWidth,
          arrowOverhang:
            (arrow?.getBoundingClientRect().right ?? 0) -
            link.getBoundingClientRect().right,
        };
      });
      expect(fit.row).toBeGreaterThanOrEqual(44);
      expect(fit.row).toBeGreaterThanOrEqual(fit.label);
      expect(fit.clippedBy).toBeLessThanOrEqual(0);
      expect(fit.arrowOverhang).toBeLessThanOrEqual(0);

      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });

  test.describe(`how I work on /${locale}`, () => {
    const section = '#how-i-work';
    const points = [
      { key: 'pullRequest', numeral: 'i', kind: 'pull' },
      { key: 'gates', numeral: 'ii', kind: 'pinned' },
      { key: 'records', numeral: 'iii', kind: 'pinned' },
    ] as const;

    test('shows three numbered points in order, each with one proof link', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await expect(page.locator(`${section} [data-entrance-intro]`)).toHaveText(
        m.Sections.howIWork.intro,
      );

      const items = page.locator(`${section} ol > li`);
      await expect(items).toHaveCount(3);

      for (const [i, point] of points.entries()) {
        const item = items.nth(i);
        const numeral = item.locator('span[aria-hidden="true"]').first();
        await expect(numeral).toHaveText(point.numeral);
        await expect(item.locator('a')).toHaveCount(1);

        const link = item.getByRole('link');
        await expect(link).toContainText(m.HowIWork.points[point.key].title);
        await expect(item).toContainText(m.HowIWork.points[point.key].text);
        expect(classifyHref((await link.getAttribute('href')) ?? '')).toBe(
          point.kind,
        );
        await expect(link).toHaveAttribute('target', '_blank');
        await expect(link).toHaveAttribute('rel', /noopener/);
      }

      await expect(items.first().getByRole('link')).toHaveAttribute(
        'href',
        'https://github.com/danielrpof/drop-tracker/pull/21',
      );
      await expect(items.first().getByRole('link')).toHaveAccessibleName(
        new RegExp(`${escapeRegExp(m.HowIWork.points.pullRequest.title)}.*21`),
      );
    });

    test('makes no review, approval, merge-blocking or check-count claim', async ({
      page,
    }) => {
      // Each pattern must catch the superseded drafts, or the check would pass
      // on anything.
      for (const draft of [
        'This one reworked the Discord alerts and passed 26 checks.',
        'A change cannot merge until the pipeline passes.',
      ]) {
        expect(draft).toMatch(enClaim);
      }
      for (const draft of [
        'Este reformó las alertas de Discord y pasó 26 comprobaciones.',
        'Un cambio no se puede fusionar hasta que el pipeline pasa.',
      ]) {
        expect(draft).toMatch(esClaim);
      }

      await page.goto(`/${locale}`);
      // Visible text plus the visually hidden link hints.
      const text = (await page.locator(section).textContent()) ?? '';
      expect(text).toContain(m.HowIWork.points.gates.text);
      expect(text).not.toMatch(locale === 'en' ? enClaim : esClaim);
    });

    test('marks the intro and every point as placeholder copy', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      await expect(
        page.locator(`${section} [data-entrance-intro]`),
      ).toHaveAttribute('data-placeholder', '');
      const marked = page.locator(`${section} ol > li[data-placeholder]`);
      await expect(marked).toHaveCount(3);
    });

    test('sets one column below 860px and three from 860px', async ({
      page,
    }) => {
      const columns = () =>
        page
          .locator(`${section} ol`)
          .evaluate(
            (el) => getComputedStyle(el).gridTemplateColumns.split(' ').length,
          );

      await page.setViewportSize({ width: 859, height: 800 });
      await page.goto(`/${locale}`);
      expect(await columns()).toBe(1);

      await page.setViewportSize({ width: 860, height: 800 });
      expect(await columns()).toBe(3);
    });

    for (const width of [320, 860]) {
      test(`keeps each arrow on its title's last line and the link 44px high at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/${locale}`);

        const results = await page
          .locator(`${section} ol a`)
          .evaluateAll((anchors) =>
            anchors.map((a) => {
              const label = a.firstElementChild as HTMLElement;
              const text = label.firstChild as Text;
              const range = document.createRange();
              range.selectNodeContents(text);
              const lines = [...range.getClientRects()];
              const last = lines[lines.length - 1];
              const arrow = label
                .querySelector('[aria-hidden="true"]')
                ?.getBoundingClientRect();
              return {
                height: a.getBoundingClientRect().height,
                overlaps:
                  !!arrow && arrow.top < last.bottom && arrow.bottom > last.top,
              };
            }),
          );
        expect(results).toHaveLength(3);
        for (const r of results) {
          expect(r.height).toBeGreaterThanOrEqual(44);
          expect(r.overlaps).toBe(true);
        }

        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  });

  test.describe(`about on /${locale}`, () => {
    const section = '#about';
    const facts =
      locale === 'en'
        ? ['8th semester', 'Medellín', 'open to remote']
        : ['octavo semestre', 'Medellín', 'trabajo remoto'];

    test('keeps the intro facts and adds the marked paragraph', async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      // Literal substrings, so a copy edit that drops a fact fails here.
      const intro = await page
        .locator(`${section} [data-entrance-intro]`)
        .textContent();
      for (const fact of facts) expect(intro).toContain(fact);

      const paragraph = page.locator(`${section} p[data-placeholder]`);
      await expect(paragraph).toHaveCount(1);
      await expect(paragraph).toHaveText(m.About.body);
    });

    test('keeps the paragraph within 62ch and does not scroll sideways at 320px', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`/${locale}`);
      const widths = await page
        .locator(`${section} p[data-placeholder]`)
        .evaluate((p) => {
          const probe = document.createElement('div');
          probe.style.cssText = 'width:62ch;height:0;visibility:hidden';
          p.parentElement?.appendChild(probe);
          const limit = probe.getBoundingClientRect().width;
          probe.remove();
          return { width: p.getBoundingClientRect().width, limit };
        });
      expect(widths.limit).toBeGreaterThan(0);
      expect(widths.width).toBeLessThanOrEqual(widths.limit + 0.5);

      await page.setViewportSize({ width: 320, height: 568 });
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });

  test.describe(`redirect from /${locale}/projects`, () => {
    test('answers a temporary redirect to the Other projects section', async ({
      request,
    }) => {
      const response = await request.get(`/${locale}/projects`, {
        maxRedirects: 0,
      });

      expect(response.status()).toBe(307);
      expect(response.headers()['location']).toMatch(
        new RegExp(`/${locale}#other-projects$`),
      );
    });
  });
}

// Checks that hold on every page the site serves, in both locales.
test.describe('page-wide', () => {
  const localeOf = (url: string) => (url.startsWith('/es') ? 'es' : 'en');
  const isHome = (url: string) => /^\/(en|es)$/.test(url);
  const homePages = pages.filter(isHome);

  for (const url of pages) {
    const m = messages[localeOf(url)];

    for (const width of [320, 860]) {
      test(`${url} does not scroll sideways at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(url);

        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }

    test(`${url}: every link that opens a new tab says so and keeps its opener closed`, async ({
      page,
    }) => {
      await page.goto(url);
      const links = page.locator('a[target="_blank"]');
      const count = await links.count();
      expect(count).toBeGreaterThan(0);

      for (let i = 0; i < count; i += 1) {
        const link = links.nth(i);
        await expect(link).toHaveAttribute('rel', /noopener/);
        // The CV links name the file type in their own hint.
        const isCv = (await link.getAttribute('href'))?.endsWith('.pdf');
        const hint = isCv ? m.TopBar.cvHint : m.Proof.newTab;
        await expect(link).toHaveAccessibleName(
          new RegExp(`${escapeRegExp(hint)}$`),
        );
      }
    });

    test(`${url}: every arrow glyph is drawn in the body font`, async ({
      page,
    }) => {
      await page.goto(url);

      const result = await page.evaluate(() => {
        const body = getComputedStyle(document.body).fontFamily;
        const wrong: string[] = [];
        let found = 0;
        for (const el of document.body.querySelectorAll('*')) {
          const own = [...el.childNodes]
            .filter((node) => node.nodeType === Node.TEXT_NODE)
            .map((node) => node.textContent ?? '')
            .join('');
          if (!/[↗→]/.test(own)) continue;
          found += 1;
          if (getComputedStyle(el).fontFamily !== body) {
            wrong.push(el.outerHTML.slice(0, 100));
          }
        }
        return { body, found, wrong };
      });

      expect(result.body).not.toBe('');
      expect(result.found).toBeGreaterThan(0);
      expect(result.wrong).toEqual([]);
    });

    test(`${url}: every link in main is at least 44px high`, async ({
      page,
    }) => {
      await page.goto(url);

      const short = await page.evaluate(() =>
        [...document.querySelectorAll('main a')]
          .map((a) => ({
            html: a.outerHTML.slice(0, 100),
            height: a.getBoundingClientRect().height,
          }))
          .filter((link) => link.height < 44),
      );
      expect(short).toEqual([]);
    });
  }

  for (const url of homePages) {
    const entranceStyles = (page: Page) =>
      page.evaluate(() => {
        const items = [...document.querySelectorAll('[data-entrance-item]')];
        return {
          total: items.length,
          hidden: items
            .map((el) => {
              const style = getComputedStyle(el);
              return {
                html: el.outerHTML.slice(0, 80),
                opacity: style.opacity,
                transform: style.transform,
              };
            })
            .filter((s) => s.opacity !== '1' || s.transform !== 'none'),
        };
      });

    test.describe(`${url} entrance blocks`, () => {
      test.describe('with reduced motion', () => {
        test.use({ reducedMotion: 'reduce' });

        test('are all shown and in place', async ({ page }) => {
          await page.goto(url);
          const { total, hidden } = await entranceStyles(page);
          expect(total).toBeGreaterThan(0);
          expect(hidden).toEqual([]);
        });
      });

      test.describe('with JavaScript off', () => {
        test.use({ javaScriptEnabled: false });

        test('are all shown and in place', async ({ page }) => {
          await page.goto(url);
          const { total, hidden } = await entranceStyles(page);
          expect(total).toBeGreaterThan(0);
          expect(hidden).toEqual([]);
        });
      });
    });

    test(`${url}: the story sections have no tab stop but links, summaries and the video`, async ({
      page,
    }) => {
      await page.goto(url);

      const result = await page.evaluate(
        (ids) => {
          const natural =
            'a[href], button, input, select, textarea, summary, video[controls], audio[controls], iframe, [contenteditable]';
          let inspected = 0;
          const stops: string[] = [];
          for (const id of ids) {
            const section = document.getElementById(id);
            if (!section) continue;
            for (const el of section.querySelectorAll('*')) {
              const tabindex = el.getAttribute('tabindex');
              const stop =
                tabindex !== null ? Number(tabindex) >= 0 : el.matches(natural);
              if (!stop) continue;
              inspected += 1;
              if (!['A', 'SUMMARY', 'VIDEO'].includes(el.tagName)) {
                stops.push(el.outerHTML.slice(0, 100));
              }
            }
          }
          return { inspected, stops };
        },
        sections.slice(0, 5).map(({ id }) => id),
      );

      expect(result.inspected).toBeGreaterThan(0);
      expect(result.stops).toEqual([]);
    });
  }
});

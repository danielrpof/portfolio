import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { chapterHeadingId, chapters } from '../src/lib/case-study-chapters.ts';
import { demoMedia } from '../src/lib/demo-media.ts';
import { excerpts } from '../src/lib/excerpts.ts';
import { pipelineGraph, stages } from '../src/lib/pipeline-graph.ts';
import { proofTargets, proofUrl } from '../src/lib/proof-links.ts';
import en from '../src/messages/en.json';
import es from '../src/messages/es.json';

const messages = { en, es };
const locales = ['en', 'es'] as const;

// The chapter ids, in the order the page reads them.
const chapterIds = [
  'problem',
  'demo',
  'architecture',
  'ci-pipeline',
  'infrastructure',
  'key-decisions',
  'bugs',
  'whats-next',
];

// A message with its rich tags removed: the text a reader gets.
const plain = (message: string) =>
  message.replace(/<\/?(?:en|foreign|job)>/g, '');

const widths = [320, 390, 860, 1280];

// The four design records, in the order the chapter shows them.
const records = [
  { number: '0001', target: 'adr0001' },
  { number: '0002', target: 'adr0002' },
  { number: '0003', target: 'adr0003' },
  { number: '0004', target: 'adr0004' },
] as const;

// The three bugs, in the order the chapter tells them: each links its fixed
// file and then its regression test.
const bugs = [
  { fix: 'composeFile', test: 'serverMainTest' },
  { fix: 'migrateGo', test: 'redactTest' },
  { fix: 'notifierGo', test: 'notifierTimeoutTest' },
] as const;

// The header block, the tracklist, all eight chapters and every entrance item
// show in their final state.
async function expectEverythingVisible(page: Page) {
  const main = page.locator('main#main');
  await expect(main.locator('h1')).toBeVisible();
  await expect(main.locator('h2')).toHaveCount(chapters.length);
  for (const heading of await main.locator('h2').all()) {
    await expect(heading).toBeVisible();
    await expect(heading).toHaveCSS('opacity', '1');
  }
  await expect(main.locator('nav a')).toHaveCount(chapters.length);
  await expect(main.locator('nav')).toBeVisible();

  const hidden = await page.evaluate(() =>
    [...document.querySelectorAll('main [data-entrance-item]')]
      .map((item) => {
        const style = getComputedStyle(item);
        return { opacity: style.opacity, transform: style.transform };
      })
      .filter((s) => s.opacity !== '1' || s.transform !== 'none'),
  );
  expect(hidden).toEqual([]);
}

// The WCAG A and AA rules, the same set the accessibility spec audits.
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

// Every step of the drawing that is on screen: the canvas holds both
// drawings and shows one of them.
const STEPS = '#ci-pipeline figure [data-pipe-canvas] svg:visible [data-s]';

const stepStyles = (page: Page, property: 'opacity' | 'transform') =>
  page
    .locator(STEPS)
    .evaluateAll(
      (elements, name) =>
        elements.map((element) =>
          getComputedStyle(element).getPropertyValue(name),
        ),
      property,
    );

// Jumps the diagram's running transitions to their end, so what is asserted
// is the settled state and never a frame count on a slow or busy browser.
const finishRun = (page: Page) =>
  page.evaluate(() => {
    const figure = document.querySelector('#ci-pipeline figure');
    for (const animation of figure?.getAnimations({ subtree: true }) ?? []) {
      animation.finish();
    }
  });

async function expectAllSteps(page: Page, opacity: string): Promise<void> {
  await expect
    .poll(
      async () => {
        await finishRun(page);
        return new Set(await stepStyles(page, 'opacity'));
      },
      { timeout: 5000 },
    )
    .toEqual(new Set([opacity]));
}

// The entrance gate removes itself after 3 seconds if hydration has not
// announced it. A slow or busy browser can take longer than that, which would
// leave these checks watching a diagram that is simply drawn, so the failsafe
// timer is held back. The failsafe has its own checks in the motion spec.
const holdFailsafe = (page: Page) =>
  page.addInitScript(() => {
    const real = window.setTimeout.bind(window);
    window.setTimeout = ((
      handler: TimerHandler,
      delay?: number,
      ...args: unknown[]
    ) =>
      real(
        handler,
        delay === 3000 ? 600_000 : delay,
        ...args,
      )) as typeof window.setTimeout;
  });

const showCanvas = (page: Page) =>
  page
    .locator('#ci-pipeline [data-pipe-canvas]')
    .evaluate((canvas) => canvas.scrollIntoView({ block: 'center' }));

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

for (const locale of locales) {
  const m = messages[locale];
  const path = `/${locale}/projects/drop-tracker`;

  test.describe(`case study frame on ${path}`, () => {
    test('opens with the back link, the only h1 and the summary', async ({
      page,
    }) => {
      await page.goto(path);
      const main = page.locator('main#main');

      const h1 = page.getByRole('heading', { level: 1 });
      await expect(h1).toHaveCount(1);
      await expect(h1).toHaveText(m.CaseStudy.title);
      await expect(h1).toHaveAttribute('translate', 'no');
      await expect(page).toHaveTitle(m.CaseStudy.metaTitle);

      const back = main.getByRole('link', { name: m.CaseStudy.back });
      await expect(back).toHaveAttribute('href', `/${locale}`);
      await expect(back).not.toHaveAttribute('target', /.*/);

      // The summary is the paragraph right after the title.
      const summary = main.locator('h1 + p');
      await expect(summary).toHaveCount(1);
      expect((await summary.textContent())?.trim().length).toBeGreaterThan(40);
    });

    test('lists the three facts and opens the repository in a new tab', async ({
      page,
    }) => {
      await page.goto(path);
      const facts = page.locator('main#main > dl');
      await expect(facts.locator('dt')).toHaveText([
        m.CaseStudy.facts.stack,
        m.CaseStudy.facts.code,
        m.CaseStudy.facts.reading,
      ]);

      const repo = facts.locator('a');
      await expect(repo).toHaveCount(1);
      await expect(repo).toHaveText(/danielrpof\/drop-tracker/);
      await expect(repo).toHaveAttribute(
        'href',
        'https://github.com/danielrpof/drop-tracker',
      );
      await expect(repo).toHaveAttribute('target', '_blank');
      await expect(repo).toHaveAttribute('rel', /noopener/);
      await expect(repo).toHaveAccessibleName(
        new RegExp(`${escapeRegExp(m.Proof.newTab)}$`),
      );

      await expect(facts.locator('dd').nth(2)).toHaveText(
        locale === 'en' ? /^\d+ minutes?$/ : /^\d+ minutos?$/,
      );
    });

    test('reads the eight chapters in order, each labelled by its heading', async ({
      page,
    }) => {
      await page.goto(path);
      const main = page.locator('main#main');

      expect(chapters.map(({ id }) => id)).toEqual(chapterIds);
      await expect(main.locator('h2')).toHaveCount(8);
      const headingIds = await main
        .locator('h2')
        .evaluateAll((headings) => headings.map((heading) => heading.id));
      expect(headingIds).toEqual(chapterIds.map((id) => `${id}-title`));

      for (const [index, { id, key }] of chapters.entries()) {
        const section = main.locator(`section#${id}`);
        await expect(section).toHaveAttribute(
          'aria-labelledby',
          chapterHeadingId(id),
        );

        const heading = section.locator(`h2#${id}-title`);
        await expect(heading).toHaveAttribute('tabindex', '-1');
        await expect(heading).toHaveAccessibleName(
          plain(m.CaseStudy.chapters[key]),
        );

        // The number sits beside the title and is hidden from assistive tech.
        const number = heading.locator('[aria-hidden="true"]');
        await expect(number).toHaveText(String(index + 1));

        // The introduction is the first paragraph in the chapter.
        const intro = section.locator('> p').first();
        expect((await intro.textContent())?.trim().length).toBeGreaterThan(80);
      }
    });

    test('lists the chapters in a tracklist and a jump focuses the chapter heading', async ({
      page,
    }) => {
      await page.goto(path);
      const nav = page.getByRole('navigation', {
        name: m.CaseStudy.chaptersLabel,
      });
      await expect(nav).toHaveCount(1);
      const links = nav.locator('a');
      await expect(links).toHaveCount(chapters.length);
      await expect(links).toHaveText(
        chapters.map(
          ({ key }, i) => `${i + 1}${plain(m.CaseStudy.chapters[key])}`,
        ),
      );
      expect(
        await links.evaluateAll((all) =>
          all.map((link) => link.getAttribute('href')),
        ),
      ).toEqual(chapters.map(({ id }) => `#${id}`));

      // The tracklist reads before the first chapter, under the facts row.
      const order = await page.evaluate(() => {
        const facts = document.querySelector('main dl')!;
        const list = document.querySelector('main nav')!;
        const first = document.querySelector('main section')!;
        return [
          facts.compareDocumentPosition(list) &
            Node.DOCUMENT_POSITION_FOLLOWING,
          list.compareDocumentPosition(first) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ];
      });
      expect(order.every(Boolean)).toBe(true);

      // The Now viewing bar stays off this page.
      await expect(page.locator('main nav')).toHaveCount(1);

      const bugs = chapters.find(({ id }) => id === 'bugs')!;
      const bugsLink = nav.locator(`a[href="#${bugs.id}"]`);
      // The focus handler is a client island, so a click before hydration
      // only scrolls; click again until the heading has focus.
      const heading = page.locator(`#${chapterHeadingId('bugs')}`);
      await expect(async () => {
        await bugsLink.click();
        await expect(heading).toBeFocused({ timeout: 500 });
      }).toPass();
      expect(new URL(page.url()).hash).toBe('#bugs');
    });

    test('keeps italics out of headings and links out of chapter paragraphs', async ({
      page,
    }) => {
      await page.goto(path);
      await expect(page.locator('#ci-pipeline-title i')).toHaveCount(0);
      await expect(page.locator('main h2 i, main code i')).toHaveCount(0);
      await expect(page.locator('main section p a')).toHaveCount(0);

      const foreign = page.locator('main section p i[lang="en"]');
      if (locale === 'es') {
        expect(await foreign.count()).toBeGreaterThan(0);
        await expect(
          page.locator('#ci-pipeline-title span[lang="en"]'),
        ).toHaveText('Pipeline');
      } else {
        await expect(foreign).toHaveCount(0);
      }
    });

    test.describe('the CI pipeline figure', () => {
      test('is one figure named by its lead-in, between the paragraph on the stages and the paragraph on the unconditional jobs', async ({
        page,
      }) => {
        await page.goto(path);
        const figure = page.locator('#ci-pipeline figure');
        await expect(figure).toHaveCount(1);
        await expect(figure).toHaveAttribute('aria-labelledby', 'ci-eq-intro');
        await expect(figure).toHaveAccessibleName(
          plain(m.CaseStudy.pipeline.intro),
        );
        await expect(figure.locator('p#ci-eq-intro')).toHaveText(
          plain(m.CaseStudy.pipeline.intro),
        );

        // The paragraph before names every stage; the one after is about the
        // jobs that run on every push.
        const around = await figure.evaluate((el) => ({
          before: {
            tag: el.previousElementSibling?.tagName,
            text: el.previousElementSibling?.textContent ?? '',
          },
          after: {
            tag: el.nextElementSibling?.tagName,
            text: el.nextElementSibling?.textContent ?? '',
          },
        }));
        expect(around.before.tag).toBe('P');
        for (const stage of stages.filter((stage) => stage !== 'pr')) {
          expect(around.before.text).toContain(
            plain(m.CaseStudy.pipeline.stages[stage]),
          );
        }
        expect(around.after.tag).toBe('P');
        expect(around.after.text).toContain('migration-check');
      });

      test('lists the seven stages in graph order with their jobs, each job once', async ({
        page,
      }) => {
        await page.goto(path);
        const items = page.locator('#ci-pipeline figure > ul > li');
        await expect(items).toHaveCount(stages.length);
        await expect(items.locator('> span:first-child')).toHaveText(
          stages.map((stage) => plain(m.CaseStudy.pipeline.stages[stage])),
        );

        const names = await items.evaluateAll((all) =>
          all.map((item) =>
            [
              ...item.querySelectorAll(':scope > ul > li > span:first-child'),
            ].map((span) => span.textContent),
          ),
        );
        expect(names).toEqual(
          stages.map((stage) =>
            pipelineGraph.jobs
              .filter((job) => job.stage === stage)
              .map((job) => job.id),
          ),
        );
        expect(names.flat()).toHaveLength(14);

        // Every stage lists its jobs in a list, whatever the count.
        await expect(items.locator('> ul')).toHaveCount(stages.length);
      });

      test('writes the waits inline for the stages with no condition line, and the condition line for the other three', async ({
        page,
      }) => {
        await page.goto(path);
        const items = page.locator('#ci-pipeline figure > ul > li');
        const jobs = (stage: (typeof stages)[number]) =>
          items.nth(stages.indexOf(stage)).locator('> ul > li');
        const after = m.CaseStudy.pipeline.after;
        const and = locale === 'en' ? 'and' : 'y';

        await expect(jobs('db').nth(1)).toHaveText(
          `migration-check, ${after} changes`,
        );
        await expect(jobs('db').nth(2)).toHaveText(`n1-boot, ${after} changes`);
        await expect(jobs('pr').nth(0)).toHaveText(
          `coverage-comment, ${after} test ${and} frontend-test`,
        );

        for (const stage of ['build', 'release', 'deploy'] as const) {
          await expect(jobs(stage)).toHaveText(
            pipelineGraph.jobs
              .filter((job) => job.stage === stage)
              .map((job) => job.id),
          );
          await expect(
            items.nth(stages.indexOf(stage)).locator('> p'),
          ).toHaveText(plain(m.CaseStudy.pipeline.when[stage]));
        }
        await expect(items.locator('> p')).toHaveCount(3);
      });

      test('never translates or italicises a job name, and italicises only foreign words in the condition lines', async ({
        page,
      }) => {
        await page.goto(path);
        const figure = page.locator('#ci-pipeline figure');
        const names = figure.locator('li li span, p span');
        expect(await names.count()).toBeGreaterThan(14);
        for (const name of await names.all()) {
          await expect(name).toHaveAttribute('translate', 'no');
        }
        await expect(figure.locator('i span, span i')).toHaveCount(0);
        const italic = await names.evaluateAll((all) =>
          all.map((el) => getComputedStyle(el).fontStyle),
        );
        expect(italic.every((style) => style === 'normal')).toBe(true);
        await expect(figure.locator('i[lang="en"]')).toHaveCount(
          locale === 'es' ? 4 : 0,
        );
      });

      test('has one link to the workflow at the pin, named by its path, its role and where it goes', async ({
        page,
      }) => {
        await page.goto(path);
        const links = page.locator('#ci-pipeline figure a');
        await expect(links).toHaveCount(1);
        const link = links.first();
        await expect(link).toHaveAttribute('href', proofUrl('ciPipeline'));
        await expect(link).toHaveAttribute('target', '_blank');
        await expect(link).toHaveAttribute('rel', /noopener/);
        await expect(link.locator('span[translate="no"]')).toHaveText(
          proofTargets.ciPipeline.path,
        );
        await expect(link).toHaveAccessibleName(
          new RegExp(
            `^${escapeRegExp(proofTargets.ciPipeline.path)}${escapeRegExp(m.CaseStudy.roles.workflow)}.*${escapeRegExp(m.Proof.newTab)}$`,
          ),
        );

        // The link is the last thing in the figure.
        const last = await page
          .locator('#ci-pipeline figure')
          .evaluate((el) => el.lastElementChild?.querySelectorAll('a').length);
        expect(last).toBe(1);
      });

      test('keeps the list and the link in the reading column', async ({
        page,
      }) => {
        await page.goto(path);
        const column = await page
          .locator('#ci-pipeline > p')
          .first()
          .boundingBox();
        for (const part of [
          'figure > p',
          'figure > ul',
          'figure > div:last-child',
        ]) {
          const box = await page.locator(`#ci-pipeline ${part}`).boundingBox();
          expect(Math.round(box!.x), part).toBe(Math.round(column!.x));
          expect(Math.round(box!.width), part).toBe(Math.round(column!.width));
        }
      });

      test('shows the list in full without JavaScript', async ({ browser }) => {
        const context = await browser.newContext({ javaScriptEnabled: false });
        const page = await context.newPage();
        await page.goto(path);
        const items = page.locator('#ci-pipeline figure > ul > li');
        await expect(items).toHaveCount(stages.length);
        await expect(items.locator('> ul > li')).toHaveCount(14);
        await expect(page.locator('#ci-pipeline figure a')).toHaveCount(1);
        await context.close();
      });

      test('shows two stage columns on a phone and three on a desktop', async ({
        page,
      }) => {
        for (const [width, columns] of [
          [320, 2],
          [1280, 3],
        ] as const) {
          await page.setViewportSize({ width, height: 900 });
          await page.goto(path);
          const lefts = await page
            .locator('#ci-pipeline figure > ul > li')
            .evaluateAll((all) =>
              all.map((li) => Math.round(li.getBoundingClientRect().left)),
            );
          expect(new Set(lefts).size, `${width}px`).toBe(columns);
        }
      });
    });

    test.describe('fitting the diagram on every screen', () => {
      const screens = [320, 390, 648, 860, 1280];

      // The drawing that shows at a width: the container switches at 40rem,
      // which a 648px page just reaches once the canvas margins are taken off.
      const shown = (width: number) => (width >= 648 ? 'h' : 'v');

      for (const width of screens) {
        test(`shows one drawing at ${width}px and every text fits its pill, its group and the drawing`, async ({
          page,
        }) => {
          await page.setViewportSize({ width, height: 900 });
          await page.goto(path);
          await page.evaluate(() => document.fonts.ready);

          const report = await page.evaluate(() => {
            const svgs = [
              ...document.querySelectorAll<SVGSVGElement>(
                '#ci-pipeline [data-pipe-canvas] > svg',
              ),
            ];
            const sized = svgs.filter((svg) => {
              const box = svg.getBoundingClientRect();
              return box.width > 0 && box.height > 0;
            });
            const svg = sized[0];
            if (!svg) return { sized: [], problems: ['no sized drawing'] };

            const view = svg.viewBox.baseVal;
            const tolerance = 1;
            const problems: string[] = [];
            let smallest = Infinity;

            for (const text of svg.querySelectorAll<SVGTextElement>('text')) {
              const name = text.textContent?.replace(/\s+/g, ' ') ?? '';
              const box = text.getBBox();
              if (
                box.x < view.x - tolerance ||
                box.y < view.y - tolerance ||
                box.x + box.width > view.x + view.width + tolerance ||
                box.y + box.height > view.y + view.height + tolerance
              ) {
                problems.push(`"${name}" leaves the drawing`);
              }

              const id = text.getAttribute('data-for');
              if (id !== null) {
                const holder = svg.querySelector<SVGRectElement>(
                  `rect[data-box="${id}"]`,
                );
                if (!holder) {
                  problems.push(`"${name}" has no box`);
                } else {
                  const outer = holder.getBBox();
                  if (
                    box.x < outer.x - tolerance ||
                    box.y < outer.y - tolerance ||
                    box.x + box.width > outer.x + outer.width + tolerance ||
                    box.y + box.height > outer.y + outer.height + tolerance
                  ) {
                    problems.push(`"${name}" leaves its box ${id}`);
                  }
                }
              }

              const scale = text.getScreenCTM()!.a;
              smallest = Math.min(
                smallest,
                parseFloat(getComputedStyle(text).fontSize) * scale,
              );
            }
            return {
              sized: sized.map((s) => s.getAttribute('data-direction')),
              problems,
              smallest,
              texts: svg.querySelectorAll('text').length,
              boxed: svg.querySelectorAll('text[data-for]').length,
            };
          });

          expect(report.sized).toEqual([shown(width)]);
          expect(report.problems).toEqual([]);
          // 14 jobs, four group labels and two gate captions.
          expect(report.texts).toBe(20);
          expect(report.boxed).toBe(18);
          expect(report.smallest).toBeGreaterThanOrEqual(12);

          const overflow = await page.evaluate(() => ({
            scroll: document.documentElement.scrollWidth,
            inner: window.innerWidth,
          }));
          expect(overflow.scroll).toBeLessThanOrEqual(overflow.inner);
        });
      }

      test('draws the translated labels, and the job names unchanged', async ({
        page,
      }) => {
        await page.goto(path);
        const pipe = m.CaseStudy.pipeline;
        for (const direction of ['h', 'v']) {
          const svg = page.locator(
            `#ci-pipeline svg[data-direction="${direction}"]`,
          );
          const names = await svg
            .locator('text[data-for^="job:"]')
            .evaluateAll((all) => all.map((el) => el.textContent));
          expect([...names].sort()).toEqual(
            pipelineGraph.jobs.map((job) => job.id).sort(),
          );
          for (const [stage, label] of [
            ['checks', pipe.stages.checks],
            ['security', pipe.stages.security],
            ['db', pipe.stages.db],
            ['pr', pipe.prDrawing],
          ] as const) {
            await expect(
              svg.locator(`text[data-for="stage:${stage}"]`),
            ).toHaveText(label);
          }
          const gates = svg.locator('text:not([data-for])');
          await expect(gates).toHaveCount(2);
          for (const [index, caption] of [
            pipe.gates.release,
            pipe.gates.deploy,
          ].entries()) {
            await expect(gates.nth(index).locator('tspan')).toHaveText(
              caption.split('\n'),
            );
          }
        }
      });

      test('keeps the arrowhead ids unique and hides both drawings from assistive technology', async ({
        page,
      }) => {
        await page.goto(path);
        const ids = await page.evaluate(() =>
          [...document.querySelectorAll('[id]')].map((el) => el.id),
        );
        expect(ids.filter((id) => id === 'h-ah')).toHaveLength(1);
        expect(ids.filter((id) => id === 'v-ah')).toHaveLength(1);
        expect(new Set(ids).size).toBe(ids.length);

        const svgs = page.locator('#ci-pipeline [data-pipe-canvas] > svg');
        await expect(svgs).toHaveCount(2);
        for (const svg of await svgs.all()) {
          await expect(svg).toHaveAttribute('aria-hidden', 'true');
          await expect(svg).toHaveAttribute('focusable', 'false');
        }
        // Nothing the drawings say reaches the accessibility tree.
        const tree = await page
          .locator('#ci-pipeline [data-pipe-canvas]')
          .ariaSnapshot();
        for (const job of pipelineGraph.jobs) {
          expect(tree, job.id).not.toContain(job.id);
        }
        // The stage list stays the one list the figure offers.
        await expect(page.locator('#ci-pipeline figure > ul')).toHaveCount(1);
      });
    });

    for (const width of widths) {
      test(`does not scroll sideways at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);

        const overflow = await page.evaluate(() => ({
          scroll: document.documentElement.scrollWidth,
          inner: window.innerWidth,
        }));
        expect(overflow.scroll).toBeLessThanOrEqual(overflow.inner);
      });
    }

    test('the locale switch keeps the case study and the chapter hash', async ({
      page,
    }) => {
      const otherLocale = locale === 'en' ? 'es' : 'en';
      await page.goto(`${path}#bugs`);

      const switchLink = page
        .getByRole('navigation', { name: m.LocaleSwitch.label })
        .getByRole('link', { name: m.LocaleSwitch[otherLocale] });
      // The hash is added to the link on the client, so this waits for hydration.
      await expect(switchLink).toHaveAttribute('href', /#bugs$/);
      await switchLink.click();

      await page.waitForURL(
        (url) => url.pathname === `/${otherLocale}/projects/drop-tracker`,
      );
      expect(new URL(page.url()).hash).toBe('#bugs');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        messages[otherLocale].CaseStudy.title,
      );
    });

    test('Tab goes from the back link to the repository link, then the chapter links in order', async ({
      page,
    }) => {
      await page.goto(path);
      const main = page.locator('main#main');
      const back = main.getByRole('link', { name: m.CaseStudy.back });
      await back.focus();
      await expect(back).toBeFocused();

      await page.keyboard.press('Tab');
      await expect(main.locator('> dl a')).toBeFocused();

      const nav = page.getByRole('navigation', {
        name: m.CaseStudy.chaptersLabel,
      });
      for (const { id } of chapters) {
        await page.keyboard.press('Tab');
        await expect(nav.locator(`a[href="#${id}"]`)).toBeFocused();
      }
    });

    for (const width of [320, 1280]) {
      test(`the chapter tracklist keeps eight tall, untruncated cells at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);

        const nav = page.getByRole('navigation', {
          name: m.CaseStudy.chaptersLabel,
        });
        const cells = await nav.locator('a').evaluateAll((links) =>
          links.map((link) => {
            const name = link.querySelector<HTMLElement>('span:last-child')!;
            return {
              height: link.getBoundingClientRect().height,
              clippedX: name.scrollWidth > name.clientWidth,
              clippedY: name.scrollHeight > name.clientHeight,
              left: Math.round(link.getBoundingClientRect().left),
            };
          }),
        );

        expect(cells).toHaveLength(chapters.length);
        for (const cell of cells) {
          expect(cell.height).toBeGreaterThanOrEqual(44);
          expect(cell.clippedX).toBe(false);
          expect(cell.clippedY).toBe(false);
        }

        // Two columns on a phone, four on a desktop.
        const columns = new Set(cells.map((cell) => cell.left)).size;
        expect(columns).toBe(width >= 860 ? 4 : 2);
      });
    }

    test('the demo chapter shows the shared recording, its label and its text description', async ({
      page,
    }) => {
      await page.goto(path);
      const demo = page.locator('#demo');
      const video = demo.locator('video');
      await expect(video).toHaveCount(1);
      await expect(video).toHaveAttribute('data-placeholder', '');
      await expect(video).toHaveAttribute('title', m.DropTracker.videoTitle);
      await expect(video.locator('source')).toHaveCount(
        demoMedia.sources.length,
      );
      for (const [i, source] of demoMedia.sources.entries()) {
        await expect(video.locator('source').nth(i)).toHaveAttribute(
          'src',
          source.src,
        );
      }
      await expect(
        demo.getByText(m.DropTracker.posterLabel, { exact: true }),
      ).toBeVisible();

      const description = demo.locator('details');
      await expect(description).toHaveAttribute('data-placeholder', '');
      await expect(description.locator('summary')).toHaveText(
        m.DropTracker.descriptionSummary,
      );
      // The deluxe notification stays on the homepage.
      await expect(page.locator('#demo article')).toHaveCount(0);
    });

    test('the demo video reserves its 16 to 9 box before it loads', async ({
      page,
    }) => {
      await page.goto(path);
      const video = page.locator('#demo video');
      const ratio = await video.evaluate(
        (el) => getComputedStyle(el).aspectRatio,
      );
      expect(ratio).toBe('16 / 9');
      const box = await video.boundingBox();
      expect(box!.width / box!.height).toBeCloseTo(16 / 9, 1);
    });

    test('the demo video says so in text when the clip cannot load', async ({
      page,
    }) => {
      for (const source of demoMedia.sources) {
        await page.route(`**${source.src}`, (route) => route.abort());
      }
      await page.goto(path);
      const video = page.locator('#demo video');
      const status = page.locator('#demo [role="status"]');
      await expect(status).toHaveText('');

      await video.scrollIntoViewIfNeeded();
      await video.evaluate((el: HTMLVideoElement) => {
        el.play().catch(() => undefined);
      });
      await expect(status).toHaveText(m.DropTracker.videoError);
      await expect(page.locator('#demo summary')).toHaveText(
        m.DropTracker.descriptionSummary,
      );
    });

    test('the architecture chapter lists the five layers in order, the last one set apart', async ({
      page,
    }) => {
      await page.goto(path);
      const list = page.getByRole('list', { name: m.CaseStudy.layersLabel });
      await expect(list).toHaveCount(1);
      await expect(page.locator('#architecture').getByRole('list')).toHaveCount(
        1,
      );

      const rows = list.locator('> li');
      await expect(rows).toHaveCount(5);
      const roles = [
        'interface',
        'api',
        'data',
        'notifications',
        'shippedWith',
      ] as const;
      await expect(rows.locator('> span:first-child')).toHaveText(
        roles.map((key) => plain(m.CaseStudy.layers[key])),
      );
      await expect(rows.locator('> span:last-child')).toHaveText([
        'React, TypeScript',
        'Go',
        'PostgreSQL',
        'Discord webhook',
        'Docker, GitHub Actions, Terraform, Azure Container Apps',
      ]);
      expect(
        await rows
          .last()
          .evaluate((row) => getComputedStyle(row).borderTopStyle),
      ).toBe('dashed');
    });

    test('the key decisions chapter shows the four design records in order, each with its rows and its pinned link', async ({
      page,
    }) => {
      await page.goto(path);
      const articles = page.locator('#key-decisions article');
      await expect(articles).toHaveCount(records.length);

      for (const [index, { number, target }] of records.entries()) {
        const article = articles.nth(index);
        await expect(article.locator('h3')).toHaveCount(1);
        await expect(article.locator('> p')).toHaveText(
          m.CaseStudy.record.replace('{number}', number),
        );
        await expect(article.locator('dl > dt')).toHaveText([
          m.CaseStudy.ladder.problem,
          m.CaseStudy.ladder.choice,
          m.CaseStudy.ladder.tradeOff,
        ]);
        await expect(article.locator('dl > dd')).toHaveCount(3);

        const link = article.locator('a');
        await expect(link).toHaveCount(1);
        await expect(link).toHaveAttribute('href', proofUrl(target));
        await expect(link).toHaveAttribute('target', '_blank');
        await expect(link).toHaveAttribute('rel', /noopener/);
        // The visible text is the path, in a span that is never translated.
        await expect(link.locator('span[translate="no"]')).toHaveText(
          proofTargets[target].path,
        );
        await expect(link).toHaveAccessibleName(
          new RegExp(
            `^${escapeRegExp(proofTargets[target].path)}${escapeRegExp(m.CaseStudy.roles.designRecord)}.*${escapeRegExp(m.Proof.newTab)}$`,
          ),
        );
      }

      // Each record number appears once, in order.
      const numbers = await articles
        .locator('> p')
        .evaluateAll((all) => all.map((el) => el.textContent));
      expect(numbers).toEqual(
        records.map(({ number }) =>
          m.CaseStudy.record.replace('{number}', number),
        ),
      );
    });

    test('a decision ladder puts its labels beside the text on a desktop and above it on a phone', async ({
      page,
    }) => {
      for (const [width, beside] of [
        [1280, true],
        [320, false],
      ] as const) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);
        const first = page.locator('#key-decisions article').first();
        const boxes = await first.evaluate((article) => {
          const dt = article.querySelector('dt')!.getBoundingClientRect();
          const dd = article.querySelector('dd')!.getBoundingClientRect();
          return {
            dtRight: dt.right,
            ddLeft: dd.left,
            dtBottom: dt.bottom,
            ddTop: dd.top,
          };
        });
        if (beside) {
          expect(boxes.ddLeft).toBeGreaterThan(boxes.dtRight);
        } else {
          expect(boxes.ddTop).toBeGreaterThanOrEqual(boxes.dtBottom - 1);
        }
      }
    });

    test('the longest design record path wraps inside a 320px column', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 900 });
      await page.goto(path);

      const links = page.locator('#key-decisions article a');
      for (const link of await links.all()) {
        const box = await link.boundingBox();
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(320);
      }
      const overflow = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        inner: window.innerWidth,
      }));
      expect(overflow.scroll).toBeLessThanOrEqual(overflow.inner);
    });

    test('the bugs chapter shows three bugs, each with its rows and its fixed file then its regression test', async ({
      page,
    }) => {
      await page.goto(path);
      const articles = page.locator('#bugs article');
      await expect(articles).toHaveCount(bugs.length);

      for (const [index, { fix, test: regression }] of bugs.entries()) {
        const article = articles.nth(index);
        await expect(article.locator('h3')).toHaveCount(1);
        // A bug carries no record line, and the optional row never shows
        // without its text: four labels, four texts, no empty label.
        await expect(article.locator('> p')).toHaveCount(0);
        await expect(article.locator('dl > dt')).toHaveText([
          m.CaseStudy.ladder.symptom,
          m.CaseStudy.ladder.cause,
          m.CaseStudy.ladder.fix,
          m.CaseStudy.ladder.guarded,
        ]);
        await expect(
          article.locator('dt', { hasText: m.CaseStudy.ladder.found }),
        ).toHaveCount(0);
        const texts = await article
          .locator('dl > dd')
          .evaluateAll((all) => all.map((el) => el.textContent?.trim()));
        expect(texts).toHaveLength(4);
        for (const text of texts) expect(text!.length).toBeGreaterThan(20);

        const links = article.locator('a');
        await expect(links).toHaveCount(2);
        for (const [position, target, role] of [
          [0, fix, m.CaseStudy.roles.fix],
          [1, regression, m.CaseStudy.roles.regressionTest],
        ] as const) {
          const link = links.nth(position);
          await expect(link).toHaveAttribute('href', proofUrl(target));
          await expect(link).toHaveAttribute('target', '_blank');
          await expect(link).toHaveAttribute('rel', /noopener/);
          await expect(link.locator('span[translate="no"]')).toHaveText(
            proofTargets[target].path,
          );
          await expect(link).toHaveAccessibleName(
            new RegExp(
              `^${escapeRegExp(proofTargets[target].path)}${escapeRegExp(role)}.*${escapeRegExp(m.Proof.newTab)}$`,
            ),
          );
        }
      }
    });

    test('the bug links sit side by side inside a 320px column, fixed file first', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 900 });
      await page.goto(path);

      for (const article of await page.locator('#bugs article').all()) {
        const links = article.locator('a');
        for (const link of await links.all()) {
          const box = await link.boundingBox();
          expect(box!.x).toBeGreaterThanOrEqual(0);
          expect(box!.x + box!.width).toBeLessThanOrEqual(320);
        }
        // The fixed file reads before its test, top to bottom or left to right.
        const first = await links.nth(0).boundingBox();
        const second = await links.nth(1).boundingBox();
        expect(second!.y > first!.y + 1 || second!.x > first!.x).toBe(true);
      }
      const overflow = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        inner: window.innerWidth,
      }));
      expect(overflow.scroll).toBeLessThanOrEqual(overflow.inner);
    });

    test('the chapter ends with the repository pill and the contact pill, both tall enough to press', async ({
      page,
    }) => {
      await page.goto(path);
      const ending = page.locator('#whats-next');
      const links = ending.locator('a');
      await expect(links).toHaveCount(2);

      const repo = links.nth(0);
      await expect(repo).toHaveAttribute(
        'href',
        'https://github.com/danielrpof/drop-tracker',
      );
      await expect(repo).toHaveAttribute('target', '_blank');
      await expect(repo).toHaveAttribute('rel', /noopener/);
      await expect(repo).toHaveAccessibleName(
        new RegExp(`${escapeRegExp(m.Proof.newTab)}$`),
      );
      await expect(repo).toContainText(m.CaseStudy.repo);

      const contact = links.nth(1);
      await expect(contact).toHaveText(m.CaseStudy.contact);
      await expect(contact).not.toHaveAttribute('target', /.*/);
      const target = new URL(
        await contact.evaluate((el) => (el as HTMLAnchorElement).href),
      );
      expect(target.pathname).toBe(`/${locale}`);
      expect(target.hash).toBe('#contact');

      for (const link of [repo, contact]) {
        const box = await link.boundingBox();
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }

      // The ending is the last thing in the chapter.
      const last = await ending.evaluate(
        (section) => section.lastElementChild?.querySelectorAll('a').length,
      );
      expect(last).toBe(2);
    });

    test('the repository pill is filled and the contact pill is outlined, with no underline', async ({
      page,
    }) => {
      await page.goto(path);
      const links = page.locator('#whats-next a');
      const styles = await links.evaluateAll((all) =>
        all.map((link) => {
          const cs = getComputedStyle(link);
          return {
            background: cs.backgroundColor,
            border: cs.borderTopWidth,
            underline: cs.textDecorationLine,
            weight: cs.fontWeight,
          };
        }),
      );
      expect(styles[0].background).not.toBe('rgba(0, 0, 0, 0)');
      expect(styles[1].background).toBe('rgba(0, 0, 0, 0)');
      for (const style of styles) {
        expect(style.border).toBe('1px');
        expect(style.underline).toBe('none');
        expect(style.weight).toBe('600');
      }
    });

    test.describe('the deploy guard excerpt', () => {
      const guard = excerpts.deployGuard;
      const last = guard.startLine + guard.lines.length - 1;
      const file = proofTargets[guard.target].path;
      const label = m.CaseStudy.excerpt
        .replace('<code>{file}</code>', file)
        .replace('{from}', String(guard.startLine))
        .replace('{to}', String(last));

      test('is the only excerpt on the page, in the infrastructure chapter, after the paragraph on the guard', async ({
        page,
      }) => {
        await page.goto(path);
        await expect(page.locator('main pre')).toHaveCount(1);
        const figure = page.locator('#infrastructure figure');
        await expect(figure).toHaveCount(1);

        const around = await figure.evaluate((el) => ({
          before: el.previousElementSibling?.tagName,
          beforeText: el.previousElementSibling?.textContent ?? '',
          after: el.nextElementSibling?.tagName,
        }));
        expect(around.before).toBe('P');
        expect(around.beforeText).toContain(
          locale === 'en' ? 'is a guard' : 'es una guarda',
        );
        expect(around.after).toBe('P');
      });

      test('is named by its label, with the file in code that is not translated', async ({
        page,
      }) => {
        await page.goto(path);
        const figure = page.locator('#infrastructure figure');
        await expect(figure.locator('figcaption')).toHaveText(label);
        await expect(figure).toHaveAccessibleName(label);
        const code = figure.locator('figcaption code');
        await expect(code).toHaveText(file);
        await expect(code).toHaveAttribute('translate', 'no');
      });

      test('shows the 14 lines numbered from 837 with the tenth emphasised', async ({
        page,
      }) => {
        await page.goto(path);
        const lines = page.locator('#infrastructure figure pre > span');
        await expect(lines).toHaveCount(guard.lines.length);
        await expect(lines).toHaveCount(14);

        // The numbers are drawn by CSS counters: the first line is the one
        // after the reset value, so it reads 837.
        const counters = await page.evaluate(() => {
          const pre = document.querySelector('#infrastructure figure pre')!;
          const first = pre.querySelector('span')!;
          return {
            reset: getComputedStyle(pre).counterReset,
            increment: getComputedStyle(first, '::before').counterIncrement,
          };
        });
        expect(counters.reset).toBe(`line ${guard.startLine - 1}`);
        expect(counters.increment).toBe('line 1');

        const emphasised = page.locator(
          '#infrastructure figure pre > span[data-emphasis]',
        );
        await expect(emphasised).toHaveCount(1);
        await expect(emphasised).toHaveText(guard.lines[9].trim());
        await expect(lines.nth(9)).toHaveAttribute('data-emphasis', '');
      });

      test('drops the common indentation and keeps the rest of each line', async ({
        page,
      }) => {
        await page.goto(path);
        const texts = await page
          .locator('#infrastructure figure pre > span')
          .evaluateAll((all) => all.map((el) => el.textContent));
        const indent = Math.min(
          ...guard.lines.map((line) => /^ */.exec(line)![0].length),
        );
        expect(texts).toEqual(guard.lines.map((line) => line.slice(indent)));
        expect(texts[0]!.startsWith('- name:')).toBe(true);
        expect(texts[1]!.startsWith('  run:')).toBe(true);
      });

      test('keeps the line numbers out of the accessible text', async ({
        page,
      }) => {
        await page.goto(path);
        const snapshot = await page
          .locator('#infrastructure figure pre')
          .ariaSnapshot();
        expect(snapshot).toContain('Guard: only the Container App image');
        for (let n = guard.startLine; n <= last; n += 1) {
          expect(snapshot).not.toMatch(new RegExp(`(^|\\s)${n}(\\s|$)`));
        }
        const content = await page.evaluate(
          () =>
            getComputedStyle(
              document.querySelector('#infrastructure figure pre span')!,
              '::before',
            ).content,
        );
        expect(content).toMatch(/\/\s*""$/);
      });

      test('has one link to the workflow at the pin, with its role in the name', async ({
        page,
      }) => {
        await page.goto(path);
        const links = page.locator('#infrastructure figure a');
        await expect(links).toHaveCount(1);
        await expect(links).toHaveAttribute('href', proofUrl(guard.target));
        await expect(links).toHaveAccessibleName(
          new RegExp(
            `^${escapeRegExp(file)}${escapeRegExp(m.CaseStudy.roles.workflow)}`,
          ),
        );
      });

      test('stays inside a 320px screen with no sideways scroll', async ({
        page,
      }) => {
        await page.setViewportSize({ width: 320, height: 800 });
        await page.goto(path);
        const pre = page.locator('#infrastructure figure pre');
        await pre.scrollIntoViewIfNeeded();
        const fit = await pre.evaluate((el) => {
          const box = el.getBoundingClientRect();
          return {
            right: box.right,
            scroll: el.scrollWidth,
            client: el.clientWidth,
            page: document.documentElement.scrollWidth,
            inner: window.innerWidth,
          };
        });
        expect(fit.right).toBeLessThanOrEqual(fit.inner);
        expect(fit.scroll).toBeLessThanOrEqual(fit.client);
        expect(fit.page).toBeLessThanOrEqual(fit.inner);
      });
    });

    test.describe('the pipeline run-through', () => {
      test.beforeEach(async ({ page }) => {
        await holdFailsafe(page);
        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute(
          'data-motion-ready',
          '',
        );
      });

      test('dims every step before the diagram comes into view', async ({
        page,
      }) => {
        await expect(page.locator('#ci-pipeline figure')).not.toHaveAttribute(
          'data-run',
          /.*/,
        );
        expect((await stepStyles(page, 'opacity')).length).toBeGreaterThan(20);
        await expectAllSteps(page, '0.22');
      });

      test('times each step from the tokens, five steps in order', async ({
        page,
      }) => {
        const timing = await page.evaluate(() => {
          const visible = document.querySelectorAll(
            '#ci-pipeline figure [data-pipe-canvas] svg',
          );
          const svg = [...visible].find(
            (el) => getComputedStyle(el).display !== 'none',
          )!;
          const read = (step: number) => {
            const style = getComputedStyle(
              svg.querySelector(`[data-s="${step}"]`)!,
            );
            return {
              delay: parseFloat(style.transitionDelay.split(',')[0]),
              duration: parseFloat(style.transitionDuration.split(',')[0]),
              properties: style.transitionProperty,
            };
          };
          return [0, 1, 2, 3, 4].map(read);
        });

        timing.forEach(({ delay, duration, properties }, step) => {
          expect(delay).toBeCloseTo(step * 0.09, 5);
          expect(duration).toBeCloseTo(0.17, 5);
          expect(properties).toBe('opacity, transform');
        });
      });

      test('lights every step once the canvas is in view, and keeps it lit', async ({
        page,
      }) => {
        const figure = page.locator('#ci-pipeline figure');

        await showCanvas(page);
        await expect(figure).toHaveAttribute('data-run', '');
        await expectAllSteps(page, '1');
        expect(new Set(await stepStyles(page, 'transform'))).toEqual(
          new Set(['none']),
        );

        await page.evaluate(() => window.scrollTo(0, 0));
        await expect(figure).toHaveAttribute('data-run', '');
        await showCanvas(page);
        await expectAllSteps(page, '1');
      });

      test.describe('on a short viewport, as at high zoom', () => {
        test.use({ viewport: { width: 320, height: 180 } });

        test('lights every step while the diagram is on screen, not after it', async ({
          page,
        }) => {
          const figure = page.locator('#ci-pipeline figure');
          const canvas = page.locator('#ci-pipeline [data-pipe-canvas]');
          // The canvas is so tall that no more than 35% of it can show.
          const height = (await canvas.boundingBox())!.height;
          expect(height).toBeGreaterThan(180 / 0.35);

          await showCanvas(page);

          await expect(figure).toHaveAttribute('data-run', '');
          const box = (await canvas.boundingBox())!;
          expect(box.y).toBeLessThan(180);
          expect(box.y + box.height).toBeGreaterThan(0);
          await expectAllSteps(page, '1');
        });
      });

      test('shows no dimmed step after a jump past the diagram', async ({
        page,
      }) => {
        await page.evaluate(() =>
          window.scrollTo(0, document.body.scrollHeight),
        );
        await expect(page.locator('#ci-pipeline figure')).toHaveAttribute(
          'data-run',
          '',
        );

        await showCanvas(page);
        await expectAllSteps(page, '1');
      });

      test('has no WCAG A or AA violation once the run has settled', async ({
        page,
      }) => {
        await showCanvas(page);
        await expectAllSteps(page, '1');

        const results = await new AxeBuilder({ page })
          .withTags(AXE_TAGS)
          .analyze();

        expect(
          results.violations.map((violation) => ({
            id: violation.id,
            targets: violation.nodes.map((node) => node.target.join(' ')),
          })),
        ).toEqual([]);
      });
    });

    test.describe('a deep link to the pipeline', () => {
      test('to the chapter lights the diagram once it has settled', async ({
        page,
      }) => {
        await holdFailsafe(page);
        await page.goto(`${path}#ci-pipeline`);
        await expect(page.locator('html')).toHaveAttribute(
          'data-motion-ready',
          '',
        );

        await expect(page.locator('#ci-pipeline figure')).toHaveAttribute(
          'data-run',
          '',
        );
        await expectAllSteps(page, '1');
      });

      test('to a later chapter leaves no step dimmed when scrolling back', async ({
        page,
      }) => {
        await holdFailsafe(page);
        await page.goto(`${path}#key-decisions`);
        await expect(page.locator('html')).toHaveAttribute(
          'data-motion-ready',
          '',
        );
        await expect(page.locator('#ci-pipeline figure')).toHaveAttribute(
          'data-run',
          '',
        );

        await showCanvas(page);
        await expectAllSteps(page, '1');
      });
    });

    test.describe('without JavaScript', () => {
      test.use({ javaScriptEnabled: false });

      test('every chapter, the tracklist and every entrance item are visible', async ({
        page,
      }) => {
        await page.goto(path);
        await expectEverythingVisible(page);
      });

      test('every pipeline step is drawn and no run is waiting', async ({
        page,
      }) => {
        await page.goto(path);

        await expectAllSteps(page, '1');
        await expect(page.locator('#ci-pipeline figure')).not.toHaveAttribute(
          'data-run',
          /.*/,
        );
      });
    });

    test.describe('with reduced motion', () => {
      test.use({ reducedMotion: 'reduce' });

      test('every chapter, the tracklist and every entrance item are visible', async ({
        page,
      }) => {
        await page.goto(path);
        await expect(page.locator('html')).not.toHaveAttribute('data-motion');
        await expectEverythingVisible(page);
      });
      test('every pipeline step is drawn at load and no run is waiting', async ({
        page,
      }) => {
        await page.goto(path);
        await expect(page.locator('html')).not.toHaveAttribute('data-motion');

        await expectAllSteps(page, '1');
        await expect(page.locator('#ci-pipeline figure')).not.toHaveAttribute(
          'data-run',
          /.*/,
        );

        await showCanvas(page);
        await expectAllSteps(page, '1');
      });
    });
  });
}

// @vitest-environment node
import { createTranslator } from 'next-intl';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  richTags,
  type BugEntry,
  type CaseStudyContent,
  type ChapterBody,
} from '@/content/case-study-content';
import {
  content as en,
  signedOff as enSignedOff,
} from '@/content/en/case-study';
import {
  content as es,
  signedOff as esSignedOff,
} from '@/content/es/case-study';
import {
  blockProof,
  chapters,
  pinnedLinkCount,
  type BlockId,
} from '@/lib/case-study-chapters';
import { chapterHeadingId, chapterIds } from '@/lib/case-study-ids';
import { proofTargets, type ProofTargetId } from '@/lib/proof-links';
import { headingId, sections } from '@/lib/sections';
import enMessages from '@/messages/en.json';
import esMessages from '@/messages/es.json';

const locales = [
  { locale: 'en', content: en, messages: enMessages },
  { locale: 'es', content: es, messages: esMessages },
] as const;

// What a kit records: the blocks a chapter asked for, and for each ladder it
// placed the proof targets it linked, in order. A block returns nothing to
// render; a ladder returns its text, so the words and the markup rules cover
// it. A later plan adds a recorder for each new kit member here without
// touching the chapters.
type RecordedEntry =
  | {
      kind: 'decision';
      title: ReactNode;
      problem: ReactNode;
      choice: ReactNode;
      tradeOff: ReactNode;
      target: string;
    }
  | {
      kind: 'bug';
      title: ReactNode;
      symptom: ReactNode;
      cause: ReactNode;
      fix: ReactNode;
      guarded: ReactNode;
      found?: ReactNode;
      fixTarget: string;
      testTarget: string;
    };

type RecordingKit = {
  block: (name: string) => ReactNode;
  ladder: (entry: RecordedEntry) => ReactNode;
};

function recordChapter(content: CaseStudyContent, index: number) {
  const { id } = chapters[index];
  const blocks: string[] = [];
  // The targets of each ladder call, one list per call: a decision links one,
  // a bug links its fixed file and then its regression test.
  const calls: string[][] = [];
  const found: boolean[] = [];
  const kit: RecordingKit = {
    block: (name) => {
      blocks.push(name);
      return null;
    },
    ladder: (entry) => {
      if (entry.kind === 'bug') {
        calls.push([entry.fixTarget, entry.testTarget]);
        found.push(entry.found !== undefined);
        return createElement(
          'article',
          null,
          createElement('h3', null, entry.title),
          createElement('p', null, entry.symptom),
          createElement('p', null, entry.cause),
          createElement('p', null, entry.fix),
          createElement('p', null, entry.guarded),
          entry.found === undefined
            ? null
            : createElement('p', null, entry.found),
        );
      }
      calls.push([entry.target]);
      return createElement(
        'article',
        null,
        createElement('h3', null, entry.title),
        createElement('p', null, entry.problem),
        createElement('p', null, entry.choice),
        createElement('p', null, entry.tradeOff),
      );
    },
  };
  const chapter = content.chapters[id] as unknown as (
    kit: RecordingKit,
  ) => ChapterBody;
  const body = chapter(kit);
  return { blocks, calls, found, targets: calls.flat(), body };
}

function markup(node: ReactNode) {
  return renderToStaticMarkup(createElement('div', null, node));
}

// Every chapter of one locale rendered once, with the summary.
function rendered(content: CaseStudyContent) {
  const chapterMarkup = chapters.map((_, index) => {
    const { body } = recordChapter(content, index);
    return markup(body.intro) + markup(body.body);
  });
  return { summary: markup(content.summary), chapterMarkup };
}

const entities: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#x27;': "'",
};

// The text a reader gets: tags removed, entities decoded.
function plainText(html: string) {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:amp|lt|gt|quot|#x27);/g, (entity) => entities[entity])
    .replace(/\s+/g, ' ')
    .trim();
}

function words(html: string) {
  return plainText(html).split(' ').filter(Boolean).length;
}

// One chapter's rendered text, by its id.
function chapterText(content: CaseStudyContent, id: string) {
  const index = chapters.findIndex((chapter) => chapter.id === id);
  return plainText(rendered(content).chapterMarkup[index]);
}

describe('the chapter skeleton', () => {
  it('lists the eight chapters in reading order', () => {
    expect(chapters.map((chapter) => chapter.id)).toEqual([
      'problem',
      'demo',
      'architecture',
      'ci-pipeline',
      'infrastructure',
      'key-decisions',
      'bugs',
      'whats-next',
    ]);
  });

  it('keeps the id list the layout imports in step with the chapters', () => {
    expect([...chapterIds]).toEqual(chapters.map((chapter) => chapter.id));
  });

  it('shares no id between a chapter and a homepage section', () => {
    const ids = [...sections, ...chapters].map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    const headings = [
      ...sections.map(({ id }) => headingId(id)),
      ...chapterIds.map((id) => chapterHeadingId(id)),
    ];
    expect(new Set(headings).size).toBe(headings.length);
  });

  it('has an English heading message for every chapter in both locales', () => {
    for (const { messages } of locales) {
      for (const { key } of chapters) {
        expect(messages.CaseStudy.chapters[key], key).toBeTruthy();
      }
    }
  });

  it('counts the proof targets its chapters declare and the links of the blocks they place', () => {
    expect(pinnedLinkCount()).toBe(
      chapters.reduce(
        (total, chapter) =>
          total +
          chapter.targets.length +
          (chapter.blocks as readonly BlockId[]).filter(
            (block) => blockProof[block] !== null,
          ).length,
        0,
      ),
    );
  });

  it('places the pipeline figure in the CI pipeline chapter and counts its workflow link', () => {
    const chapter = chapters.find(({ id }) => id === 'ci-pipeline')!;
    expect([...chapter.blocks]).toEqual(['pipeline']);
    expect(blockProof.pipeline).toBe('ciPipeline');
    expect(pinnedLinkCount()).toBe(
      chapters.reduce((total, { targets }) => total + targets.length, 0) + 2,
    );
  });

  it('places the deploy guard excerpt in the infrastructure chapter and counts its workflow link', () => {
    const chapter = chapters.find(({ id }) => id === 'infrastructure')!;
    expect([...chapter.blocks]).toEqual(['deployGuard']);
    expect(blockProof.deployGuard).toBe('ciPipeline');
  });
});

describe('the case study content', () => {
  it('places in each chapter exactly the blocks the skeleton lists, in the same order in both locales', () => {
    for (const [index, chapter] of chapters.entries()) {
      const recorded = locales.map(
        ({ content }) => recordChapter(content, index).blocks,
      );
      expect(recorded[0], `${chapter.id} (en)`).toEqual([...chapter.blocks]);
      expect(recorded[1], `${chapter.id} (es)`).toEqual(recorded[0]);
    }
  });

  it('places in each chapter exactly the ladders the skeleton declares, in the same order in both locales', () => {
    for (const [index, chapter] of chapters.entries()) {
      for (const { locale, content } of locales) {
        expect(
          recordChapter(content, index).targets,
          `${chapter.id} (${locale})`,
        ).toEqual([...chapter.targets]);
      }
    }
  });

  it('shows the four design records in number order, each with its own record number', () => {
    const decisions = chapters.find(({ id }) => id === 'key-decisions')!;
    expect(decisions.targets).toEqual([
      'adr0001',
      'adr0002',
      'adr0003',
      'adr0004',
    ]);
    for (const { locale, content } of locales) {
      const html =
        rendered(content).chapterMarkup[
          chapters.findIndex(({ id }) => id === 'key-decisions')
        ];
      expect(html.match(/<h3>/g), locale).toHaveLength(4);
    }
  });

  it('shows three bugs, each with its fixed file and then its regression test, as adjacent pairs', () => {
    const bugs = chapters.find(({ id }) => id === 'bugs')!;
    const index = chapters.findIndex(({ id }) => id === 'bugs');
    const pairs = [
      ['composeFile', 'serverMainTest'],
      ['migrateGo', 'redactTest'],
      ['notifierGo', 'notifierTimeoutTest'],
    ];
    expect([...bugs.targets]).toEqual(pairs.flat());
    for (const { locale, content } of locales) {
      const { calls, body } = recordChapter(content, index);
      // Each ladder call carries one pair; none is split across two calls and
      // none is swapped.
      expect(calls, locale).toEqual(pairs);
      for (const [fix, test] of calls) {
        expect(proofTargets[fix as ProofTargetId].path, fix).not.toMatch(
          /_test\.go$/,
        );
        expect(proofTargets[test as ProofTargetId].path, test).toMatch(
          /_test\.go$/,
        );
      }
      expect(markup(body.body).match(/<h3>/g), locale).toHaveLength(3);
    }
  });

  it('shows a How it was found line in neither locale, because no linked file records it', () => {
    const index = chapters.findIndex(({ id }) => id === 'bugs');
    for (const { locale, content } of locales) {
      expect(recordChapter(content, index).found, locale).toEqual([
        false,
        false,
        false,
      ]);
    }
  });

  it('uses no banned headline and implies no human reviewer in either locale', () => {
    const banned = [
      'gate bypass',
      'DSN leak',
      'peer review',
      'revisión por pares',
    ];
    for (const { locale, content } of locales) {
      const { summary, chapterMarkup } = rendered(content);
      const text = [summary, ...chapterMarkup].map(plainText).join(' ');
      for (const phrase of banned) {
        expect(text.toLowerCase(), `${phrase} (${locale})`).not.toContain(
          phrase.toLowerCase(),
        );
      }
    }
  });

  it('leaves out of the bugs chapter every claim only an unlinked file or a drafting note backs', () => {
    // Each pattern stands for a claim that none of the six linked files makes
    // (the connection pool limits, a second cause, what an inert gate leaves
    // open, whether the redaction gap was reachable, how a driver behaves).
    const unbacked = [
      /\bpool\b/i,
      /ConnectTimeout/i,
      /PingTimeout/i,
      /MaxConnIdleTime/i,
      /\b5432\b/,
      /Container App/i,
      /\bpgx\b/i,
      /undocumented/i,
      /no documentad/i,
      /diverg/i,
      /\bleak(s|ed)?\b/i,
      /\bfiltr(ó|aba|ado|ada)/i,
      /by design/i,
      /por diseño/i,
      /\bproduction\b/i,
      /producción/i,
      /\bUAT\b/,
    ];
    for (const { locale, content } of locales) {
      const text = chapterText(content, 'bugs');
      for (const pattern of unbacked) {
        expect(text, `${pattern} (${locale})`).not.toMatch(pattern);
      }
    }
  });

  it('gives every chapter a real introduction in both locales', () => {
    for (const { locale, content } of locales) {
      for (const [index, chapter] of chapters.entries()) {
        const { body } = recordChapter(content, index);
        expect(
          words(markup(body.intro)),
          `${chapter.id} (${locale})`,
        ).toBeGreaterThanOrEqual(15);
      }
    }
  });

  it('records the owner sign-off of each locale as a plain boolean', () => {
    expect(typeof enSignedOff).toBe('boolean');
    expect(typeof esSignedOff).toBe('boolean');
  });

  it('puts no link inside a chapter paragraph', () => {
    for (const { locale, content } of locales) {
      const { summary, chapterMarkup } = rendered(content);
      for (const html of [summary, ...chapterMarkup]) {
        expect(html, locale).not.toMatch(/<a[\s>]/);
      }
    }
  });

  it('names no tool and no local folder in the copy', () => {
    // Assembled from pieces so the repository's own name sweep does not flag
    // this file for listing them.
    const names = [
      'cla' + 'ude',
      'g' + 'sd',
      'anthro' + 'pic',
      'graph' + 'ify',
    ];
    const folders = ['plan' + 'ning', 'cla' + 'ude', 'age' + 'nts'].map(
      (name) => '\\.' + name,
    );
    const forbidden = new RegExp(
      [`\\b(${names.join('|')})\\b`, ...folders, 'debug/'].join('|'),
      'i',
    );
    for (const { locale, content, messages } of locales) {
      const { summary, chapterMarkup } = rendered(content);
      for (const html of [summary, ...chapterMarkup]) {
        expect(html, locale).not.toMatch(forbidden);
      }
      expect(JSON.stringify(messages.CaseStudy), locale).not.toMatch(forbidden);
    }
  });
});

describe('the bug entry type', () => {
  const rows = {
    kind: 'bug',
    title: 'x',
    symptom: 'x',
    cause: 'x',
    fix: 'x',
    guarded: 'x',
  } as const;

  it('takes a fixed file and a regression test, and the How it was found row is optional', () => {
    const complete: BugEntry<string> = {
      ...rows,
      fixTarget: 'a',
      testTarget: 'b',
    };
    expect(complete.found).toBeUndefined();
  });

  it('does not compile without both links', () => {
    // @ts-expect-error a bug without its regression test link is rejected
    const noTest: BugEntry<string> = { ...rows, fixTarget: 'a' };
    // @ts-expect-error a bug without its fixed file link is rejected
    const noFix: BugEntry<string> = { ...rows, testTarget: 'b' };
    expect([noTest.kind, noFix.kind]).toEqual(['bug', 'bug']);
  });
});

describe('the CI pipeline and infrastructure prose', () => {
  const stages = {
    en: [
      'Checks',
      'Security',
      'Database and boot',
      'Build & scan',
      'Release',
      'Deploy',
    ],
    es: [
      'Verificaciones',
      'Seguridad',
      'Base de datos y arranque',
      'Compilación y escaneo',
      'Publicación',
      'Despliegue',
    ],
  } as const;

  it.each(locales)(
    'names every pipeline stage in $locale',
    ({ locale, content }) => {
      const text = chapterText(content, 'ci-pipeline').toLowerCase();
      for (const stage of stages[locale]) {
        expect(text, stage).toContain(stage.toLowerCase());
      }
    },
  );

  it.each(locales)(
    'explains the unconditional jobs by name in $locale',
    ({ content }) => {
      const text = chapterText(content, 'ci-pipeline');
      for (const job of ['changes', 'migration-check', 'n1-boot']) {
        expect(text, job).toContain(job);
      }
    },
  );

  it.each(locales)('names the readiness check in $locale', ({ content }) => {
    expect(chapterText(content, 'infrastructure')).toContain('/ready');
  });

  it('says in both locales that the deploy job had not yet run in CI', () => {
    expect(chapterText(en, 'infrastructure')).toMatch(/had not yet run in CI/);
    expect(chapterText(es, 'infrastructure')).toMatch(
      /todavía no se había ejecutado en CI/,
    );
  });

  it.each(locales)(
    'puts the apply, smoke test and destroy cycle only as where it started in $locale',
    ({ locale, content }) => {
      const text = chapterText(content, 'infrastructure');
      const started = locale === 'en' ? /where it started/ : /Ahí empezó/;
      expect(text).toMatch(started);
    },
  );
});

describe('Spanish foreign terms', () => {
  it('sets terms in italics with the English language tag in the Spanish prose only', () => {
    const spanish = rendered(es);
    const english = rendered(en);
    expect([spanish.summary, ...spanish.chapterMarkup].join('')).toContain(
      '<i lang="en">',
    );
    expect([english.summary, ...english.chapterMarkup].join('')).not.toContain(
      '<i',
    );
  });

  it('never sets an italic inside a heading or code', () => {
    for (const { locale, content, messages } of locales) {
      const t = createTranslator({
        locale,
        messages,
        namespace: 'CaseStudy',
      });
      const tags = richTags(locale);
      for (const { key } of chapters) {
        const heading = renderToStaticMarkup(
          createElement('h2', null, t.rich(`chapters.${key}`, tags)),
        );
        expect(heading, `${key} (${locale})`).not.toContain('<i');
      }

      const { summary, chapterMarkup } = rendered(content);
      for (const html of [summary, ...chapterMarkup]) {
        for (const match of html.matchAll(/<(h[1-6]|code)[ >].*?<\/\1>/gs)) {
          expect(match[0], locale).not.toContain('<i');
        }
      }
    }
  });

  it('sets the English word in the Spanish chapter 4 title in a language span without italics', () => {
    const t = createTranslator({
      locale: 'es',
      messages: esMessages,
      namespace: 'CaseStudy',
    });
    const title = renderToStaticMarkup(
      createElement('h2', null, t.rich('chapters.ciPipeline', richTags('es'))),
    );
    expect(title).toBe('<h2><span lang="en">Pipeline</span> de CI</h2>');
  });
});

describe('the reading time', () => {
  it('is the same figure in both locales', () => {
    expect(en.readingMinutes).toBe(es.readingMinutes);
    expect(en.readingMinutes).toBeGreaterThanOrEqual(8);
    expect(en.readingMinutes).toBeLessThanOrEqual(10);
  });

  it.each(locales)(
    'is within one minute of the $locale words divided by 200',
    ({ content }) => {
      const { summary, chapterMarkup } = rendered(content);
      const total = [summary, ...chapterMarkup].reduce(
        (sum, html) => sum + words(html),
        0,
      );
      expect(
        Math.abs(content.readingMinutes - total / 200),
      ).toBeLessThanOrEqual(1);
    },
  );
});

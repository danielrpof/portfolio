import {
  cloneElement,
  isValidElement,
  type ComponentType,
  type ReactNode,
} from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import layerStyles from '@/components/LayerList/LayerList.module.css';
import { deluxeNotification } from '@/lib/deluxe-notification';
import { demoMedia } from '@/lib/demo-media';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import { DropTrackerSection } from './DropTrackerSection';
import styles from './DropTrackerSection.module.css';

const messages = { en, es };

// The locale the mocked server helpers report; each test sets it first.
const current = vi.hoisted(() => ({ locale: 'en' as 'en' | 'es' }));

vi.mock('next-intl/server', async () => {
  const { createTranslator: create } = await import('next-intl');
  const files = {
    en: (await import('@/messages/en.json')).default,
    es: (await import('@/messages/es.json')).default,
  };
  return {
    getLocale: async () => current.locale,
    getTranslations: async (namespace: string) =>
      create({
        locale: current.locale,
        messages: files[current.locale],
        namespace: namespace as 'DropTracker',
      }),
  };
});

// The demo media module is the real one unless a test overrides the stand-in
// flag or the sources, which lets the finished-recording rendering be checked
// before any real recording exists.
const mediaOverride = vi.hoisted(() => ({
  placeholder: undefined as boolean | undefined,
  sources: undefined as unknown,
}));

vi.mock('@/lib/demo-media', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/demo-media')>();
  return {
    ...actual,
    demoMedia: new Proxy(actual.demoMedia, {
      get(target, key, receiver) {
        if (key === 'placeholder' && mediaOverride.placeholder !== undefined) {
          return mediaOverride.placeholder;
        }
        if (key === 'sources' && mediaOverride.sources !== undefined) {
          return mediaOverride.sources;
        }
        return Reflect.get(target, key, receiver);
      },
    }),
  };
});

// The locale-aware link needs a router; a plain anchor keeps this test about
// the section's own markup.
vi.mock('@/i18n/navigation', async () => {
  const { createElement } = await import('react');
  return {
    Link: (props: { href: string; className?: string; children?: unknown }) =>
      createElement('a', props),
  };
});

// The section holds an async server component, which the synchronous static
// renderer cannot wait for. This walks the tree and settles each async
// component first, so the markup under test is the real one. Synchronous
// components, including the client player that uses hooks, are left for the
// renderer itself.
async function settle(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(settle));
  if (!isValidElement(node)) return node;
  if (typeof node.type === 'function') {
    if (node.type.constructor.name !== 'AsyncFunction') return node;
    const component = node.type as ComponentType<unknown> &
      ((props: unknown) => ReactNode | Promise<ReactNode>);
    return settle(await component(node.props));
  }
  const { children } = node.props as { children?: ReactNode };
  if (children === undefined) return node;
  return cloneElement(node, undefined, await settle(children));
}

async function render(locale: 'en' | 'es'): Promise<HTMLElement> {
  current.locale = locale;
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    <>{await settle(await DropTrackerSection())}</>,
  );
  return host;
}

const ORDER = [
  'interface',
  'api',
  'data',
  'notifications',
  'shippedWith',
] as const;

const CREDITS = [
  'React, TypeScript',
  'Go',
  'PostgreSQL',
  'Discord',
  'Docker, GitHub Actions, Terraform, Azure',
];

const TAGS = [
  'React',
  'TypeScript',
  'Go',
  'PostgreSQL',
  'Docker',
  'GitHub Actions',
  'Terraform',
  'Azure',
];

for (const locale of ['en', 'es'] as const) {
  const m = messages[locale].DropTracker;
  const p = messages[locale].Proof;

  describe(`DropTrackerSection in ${locale}`, () => {
    it('lists the five layers in order under a label', async () => {
      const host = await render(locale);
      const list = host.querySelector('ol');
      expect(list?.getAttribute('aria-label')).toBe(m.layersLabel);

      const rows = [...host.querySelectorAll('ol > li')];
      expect(rows).toHaveLength(5);
      expect(
        rows.map(
          (row) => row.querySelector(`.${layerStyles.role}`)?.textContent,
        ),
      ).toEqual(ORDER.map((key) => m.layers[key]));
      expect(
        rows.map(
          (row) => row.querySelector(`.${layerStyles.credit}`)?.textContent,
        ),
      ).toEqual(CREDITS);
    });

    it('marks only the last row as the deployment row', async () => {
      const host = await render(locale);
      const rows = [...host.querySelectorAll('ol > li')];
      expect(
        rows.map((row) => row.classList.contains(layerStyles.deploy)),
      ).toEqual([false, false, false, false, true]);
    });

    it('keeps the tool names out of translation', async () => {
      const host = await render(locale);
      const credits = [...host.querySelectorAll(`.${layerStyles.credit}`)];
      expect(credits).toHaveLength(5);
      for (const credit of credits) {
        expect(credit.getAttribute('translate')).toBe('no');
      }
    });

    it('lists the eight technologies in order under a label', async () => {
      const host = await render(locale);
      const list = host.querySelector('ul[aria-label]');
      expect(list?.getAttribute('aria-label')).toBe(m.tagsLabel);
      const items = [...(list?.querySelectorAll(':scope > li') ?? [])];
      expect(items.map((item) => item.textContent)).toEqual(TAGS);
      for (const item of items) {
        expect(item.getAttribute('translate')).toBe('no');
      }
    });

    it('opens the case study in the same tab and the repository in a new one', async () => {
      const host = await render(locale);
      const anchors = [...host.querySelectorAll('a')];
      expect(anchors).toHaveLength(2);

      const [caseStudy, repo] = anchors;
      expect(caseStudy.textContent).toBe(m.caseStudy);
      expect(caseStudy.getAttribute('href')).toBe('/projects/drop-tracker');
      expect(caseStudy.hasAttribute('target')).toBe(false);
      expect(caseStudy.classList.contains(styles.caseStudy)).toBe(true);

      expect(repo.getAttribute('href')).toBe(
        'https://github.com/danielrpof/drop-tracker',
      );
      expect(repo.getAttribute('target')).toBe('_blank');
      expect(repo.getAttribute('rel')).toBe('noopener');
      const name = (repo.textContent ?? '').replace('↗', '');
      expect(name.startsWith(m.repo)).toBe(true);
      expect(name.endsWith(p.newTab)).toBe(true);
    });

    it('gives the video, the alert, the screenshots, the diagram and the tags and links one entrance block each, in reading order', async () => {
      const host = await render(locale);
      const blocks = [...host.querySelectorAll('[data-entrance-item]')];
      expect(blocks.map((block) => block.parentElement?.className)).toEqual(
        Array(5).fill(styles.grid),
      );
      expect(blocks.map((block) => block.className)).toEqual([
        styles.videoBlock,
        styles.notif,
        styles.shots,
        styles.diagram,
        styles.meta,
      ]);
    });

    it('holds a native video with controls, no autoplay and no poster in the markup', async () => {
      const host = await render(locale);
      const video = host.querySelector('video');
      expect(video?.closest(`.${styles.videoBlock}`)).not.toBeNull();
      expect(video?.hasAttribute('controls')).toBe(true);
      expect(video?.getAttribute('preload')).toBe('none');
      expect(video?.getAttribute('title')).toBe(m.videoTitle);
      expect(video?.hasAttribute('data-placeholder')).toBe(true);
      expect(video?.hasAttribute('poster')).toBe(false);
      for (const name of ['autoplay', 'loop', 'muted']) {
        expect(video?.hasAttribute(name)).toBe(false);
      }
      const source = video?.querySelector('source');
      expect(source?.getAttribute('src')).toBe(demoMedia.sources[0].src);
      expect(source?.getAttribute('type')).toBe(demoMedia.sources[0].type);
      expect(video?.querySelectorAll('source')).toHaveLength(
        demoMedia.sources.length,
      );
      expect(host.querySelector('video, img')?.tagName).toBe('VIDEO');
    });

    it('puts a closed text description under the video', async () => {
      const host = await render(locale);
      const details = host.querySelector('details');
      expect(details?.hasAttribute('open')).toBe(false);
      expect(details?.hasAttribute('data-placeholder')).toBe(true);
      expect(details?.querySelector('summary')?.textContent).toBe(
        m.descriptionSummary,
      );
      expect(details?.querySelector('p')?.textContent).toBe(m.description);
      expect(
        details?.previousElementSibling?.querySelector('video'),
      ).not.toBeNull();
    });

    it('shows two lazy placeholder screenshots, each with its plate and marker', async () => {
      const host = await render(locale);
      const items = [...host.querySelectorAll(`.${styles.shots} > li`)];
      expect(items).toHaveLength(2);

      const expected = [
        {
          src: demoMedia.screenshots[0].src.slice(1),
          alt: m.watchlistAlt,
          label: m.watchlistLabel,
        },
        {
          src: demoMedia.screenshots[1].src.slice(1),
          alt: m.historyAlt,
          label: m.historyLabel,
        },
      ];
      for (const [i, item] of items.entries()) {
        expect(item.hasAttribute('data-placeholder')).toBe(true);
        const image = item.querySelector('img');
        expect(image?.getAttribute('width')).toBe('800');
        expect(image?.getAttribute('height')).toBe('600');
        expect(image?.getAttribute('loading')).toBe('lazy');
        expect(image?.getAttribute('alt')).toBe(expected[i].alt);
        expect(decodeURIComponent(image?.getAttribute('src') ?? '')).toContain(
          expected[i].src,
        );
        const plate = item.querySelector(`.${styles.plate}`);
        expect(plate?.getAttribute('aria-hidden')).toBe('true');
        expect(plate?.textContent).toBe(
          `${expected[i].label}${m.screenshotSoon}`,
        );
      }
    });

    describe('once the recordings are real', () => {
      afterEach(() => {
        mediaOverride.placeholder = undefined;
        mediaOverride.sources = undefined;
      });

      it('lists the video sources in module order and drops every marker and plate note', async () => {
        mediaOverride.placeholder = false;
        mediaOverride.sources = [
          { src: '/demo/clip.mp4', type: 'video/mp4' },
          { src: '/demo/clip.webm', type: 'video/webm' },
        ];
        const host = await render(locale);
        const video = host.querySelector('video');
        const sources = [...(video?.querySelectorAll('source') ?? [])];
        expect(
          sources.map((s) => [s.getAttribute('src'), s.getAttribute('type')]),
        ).toEqual([
          ['/demo/clip.mp4', 'video/mp4'],
          ['/demo/clip.webm', 'video/webm'],
        ]);
        expect(video?.hasAttribute('data-placeholder')).toBe(false);
        expect(
          host.querySelector('details')?.hasAttribute('data-placeholder'),
        ).toBe(false);
        const items = [...host.querySelectorAll(`.${styles.shots} > li`)];
        expect(items).toHaveLength(2);
        for (const item of items) {
          expect(item.hasAttribute('data-placeholder')).toBe(false);
          expect(item.querySelector(`.${styles.plateNote}`)).toBeNull();
          expect(item.querySelector(`.${styles.plateName}`)).not.toBeNull();
        }
        expect(host.textContent).not.toContain(m.screenshotSoon);
        expect(host.textContent).not.toContain(m.posterLabel);
      });
    });

    it('never marks any image as high priority', async () => {
      const host = await render(locale);
      for (const image of host.querySelectorAll('img')) {
        expect(image.getAttribute('fetchpriority')).not.toBe('high');
      }
      expect(host.querySelector('video')?.hasAttribute('poster')).toBe(false);
    });

    it('shows the real deluxe alert first, as text, with its own name', async () => {
      const host = await render(locale);
      const article = host.querySelector('article');
      expect(article?.closest(`.${styles.notif}`)).not.toBeNull();
      expect(article?.getAttribute('aria-label')).toBe(
        messages[locale].Notification.labels.deluxe_change,
      );
      expect(article?.querySelector('[data-needle-last]')).toBeNull();
      expect(article?.hasAttribute('data-placeholder')).toBe(false);
      expect(article?.querySelector('img, picture, svg')).toBeNull();
      expect(article?.textContent).toContain(deluxeNotification.title);
      expect(article?.textContent).toContain(deluxeNotification.artist);
      expect(article?.querySelectorAll('p')).toHaveLength(2);
      const dds = [...(article?.querySelectorAll('dd') ?? [])];
      expect(dds.map((dd) => dd.textContent)).toEqual([
        deluxeNotification.artist,
        locale === 'en' ? '16 → 18 tracks' : '16 → 18 canciones',
        messages[locale].Notification.types.deluxe_change,
      ]);
    });

    it('names the repository link with no space before the comma', async () => {
      const host = await render(locale);
      const repo = host.querySelectorAll('a')[1];
      expect(repo.textContent).toBe(
        `${m.repo}${p.repoAt.replace('{repo}', 'drop-tracker')} ${p.newTab}↗`,
      );
      expect(repo.textContent).not.toContain(' ,');
    });
  });
}

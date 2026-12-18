import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { SectionShell } from '@/components/SectionShell/SectionShell';
import shellStyles from '@/components/SectionShell/SectionShell.module.css';
import { headingId, sections } from '@/lib/sections';
import en from '@/messages/en.json';
import es from '@/messages/es.json';

const expectedIds = [
  'drop-tracker',
  'how-i-work',
  'other-projects',
  'skills',
  'about',
  'contact',
];

describe('section registry', () => {
  it('has exactly the six sections, in order', () => {
    expect(sections).toHaveLength(6);
    expect(sections.map((s) => s.id)).toEqual(expectedIds);
  });

  it('has unique ids that are lowercase hyphenated slugs', () => {
    const ids = sections.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });

  it('has unique message keys', () => {
    const keys = sections.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('derives the heading id from the section id', () => {
    expect(headingId('skills')).toBe('skills-title');
  });
});

describe('section copy', () => {
  for (const [locale, messages] of [
    ['en', en],
    ['es', es],
  ] as const) {
    it(`has a non-empty title and intro for every key in ${locale}`, () => {
      const copy: Record<string, { title: string; intro: string }> =
        messages.Sections;
      expect(Object.keys(copy).sort()).toEqual(
        sections.map((s) => s.key).sort(),
      );
      for (const { key } of sections) {
        expect(copy[key].title.trim()).not.toBe('');
        expect(copy[key].intro.trim()).not.toBe('');
      }
    });
  }

  it('names the how-I-work section in each locale', () => {
    expect(en.Sections.howIWork.title).toBe('How I work');
    expect(es.Sections.howIWork.title).toBe('Cómo trabajo');
  });
});

describe('SectionShell', () => {
  afterEach(cleanup);

  function setup() {
    return render(
      createElement(
        SectionShell,
        { id: 'skills', title: 'Skills', intro: 'Intro line.' },
        createElement('p', { 'data-testid': 'child' }, 'Later content'),
      ),
    );
  }

  it('labels the section by its heading', () => {
    const { container } = setup();
    const section = container.querySelector('section');
    expect(section).toHaveProperty('id', 'skills');
    expect(section?.getAttribute('aria-labelledby')).toBe('skills-title');
    expect(section?.hasAttribute('data-entrance')).toBe(true);
  });

  it('renders a focusable h2 inside the mask', () => {
    const { container } = setup();
    const h2 = container.querySelector('h2');
    expect(h2?.id).toBe('skills-title');
    expect(h2?.getAttribute('tabindex')).toBe('-1');
    expect(h2?.hasAttribute('data-entrance-heading')).toBe(true);
    expect(h2?.parentElement?.hasAttribute('data-entrance-mask')).toBe(true);
  });

  it('renders the intro and then the children', () => {
    const { container, getByTestId } = setup();
    const intro = container.querySelector('[data-entrance-intro]');
    expect(intro?.textContent).toBe('Intro line.');
    const child = getByTestId('child');
    expect(
      intro!.compareDocumentPosition(child) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('drops the empty shell and wraps the children in the content div', () => {
    const { container, getByTestId } = setup();
    const section = container.querySelector('section');
    expect(section?.classList.contains(shellStyles.empty)).toBe(false);
    const wrapper = getByTestId('child').parentElement;
    expect(wrapper?.classList.contains(shellStyles.content)).toBe(true);
    expect(wrapper?.classList.contains(shellStyles.contentProse)).toBe(false);
    expect(wrapper?.parentElement?.classList.contains('wrap')).toBe(true);
  });

  it('keeps the empty shell, and no content div, when there are no children', () => {
    const { container } = render(
      createElement(SectionShell, {
        id: 'contact',
        title: 'Contact',
        intro: 'Intro line.',
      }),
    );
    const section = container.querySelector('section');
    expect(section?.classList.contains(shellStyles.empty)).toBe(true);
    expect(container.querySelector(`.${shellStyles.content}`)).toBeNull();
    expect(container.querySelector(`.${shellStyles.contentProse}`)).toBeNull();
  });

  it('marks the intro as a placeholder only when asked to', () => {
    const intro = (extra: Record<string, unknown>) =>
      render(
        createElement(
          SectionShell,
          { id: 'skills', title: 'Skills', intro: 'Intro line.', ...extra },
          createElement('p', null, 'Later content'),
        ),
      ).container.querySelector('[data-entrance-intro]');

    expect(intro({})?.hasAttribute('data-placeholder')).toBe(false);
    cleanup();
    expect(
      intro({ introPlaceholder: true })?.hasAttribute('data-placeholder'),
    ).toBe(true);
  });

  it('uses the prose wrapper for a prose offset', () => {
    const { container, getByTestId } = render(
      createElement(
        SectionShell,
        { id: 'about', title: 'About', intro: 'Intro line.', offset: 'prose' },
        createElement('p', { 'data-testid': 'child' }, 'Later content'),
      ),
    );
    const wrapper = getByTestId('child').parentElement;
    expect(wrapper?.classList.contains(shellStyles.contentProse)).toBe(true);
    expect(wrapper?.classList.contains(shellStyles.content)).toBe(false);
    expect(
      container.querySelector('section')?.classList.contains(shellStyles.empty),
    ).toBe(false);
  });
});

// What each section shows is mapped next to the page, so the registry stays
// plain data that client code can import without pulling a section in.
describe('section content structure', () => {
  const root = resolve(__dirname, '..', 'src');

  function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return sourceFiles(path);
      return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)
        ? [path]
        : [];
    });
  }

  it('keeps the registry free of component imports', () => {
    const source = readFileSync(join(root, 'lib', 'sections.ts'), 'utf8');
    const imports = source.match(/^import .*$/gm) ?? [];
    expect(imports.length).toBeGreaterThan(0);
    for (const line of imports) {
      expect(line).not.toMatch(/components\/|\.tsx|react/);
    }
  });

  it('keeps the case study content data out of the layout client bundle', () => {
    const source = readFileSync(
      join(root, 'components', 'EntranceEffects', 'EntranceEffects.tsx'),
      'utf8',
    );
    expect(source).toMatch(/^'use client'/);
    expect(source).not.toMatch(
      /case-study-chapters|excerpts|case-study-content/,
    );
  });

  it('lets no client component import a section content component', () => {
    const files = sourceFiles(root);
    const clients = files.filter((file) =>
      /^\s*['"]use client['"]/.test(readFileSync(file, 'utf8')),
    );
    // The scan must see client components, or it would pass on nothing.
    expect(clients.length).toBeGreaterThan(0);
    for (const file of clients) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(
        /import [^;]*(DropTrackerSection)/,
      );
    }
  });
});

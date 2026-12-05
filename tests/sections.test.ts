import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { SectionShell } from '@/components/SectionShell/SectionShell';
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
});

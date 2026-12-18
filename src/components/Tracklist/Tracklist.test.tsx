import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Tracklist } from './Tracklist';

function render(
  items: { id: string; label: string }[],
  variant?: 'chapters',
): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    <Tracklist label="Contents" items={items} variant={variant} />,
  );
  return host;
}

describe('Tracklist', () => {
  const items = [
    { id: 'a', label: 'One' },
    { id: 'b', label: 'Two' },
  ];

  it('is a navigation landmark named by its label', () => {
    const nav = render(items).querySelector('nav');
    expect(nav?.getAttribute('aria-label')).toBe('Contents');
  });

  it('links to each item in the given order', () => {
    const links = [...render(items).querySelectorAll('nav a')];
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '#a',
      '#b',
    ]);
  });

  it('puts the number in the link text, before the name', () => {
    const links = [...render(items).querySelectorAll('nav a')];
    expect(links.map((link) => link.textContent)).toEqual(['1One', '2Two']);
    expect(links[0].querySelectorAll('span')).toHaveLength(2);
  });

  it('renders no links for no items', () => {
    expect(render([]).querySelectorAll('a')).toHaveLength(0);
  });

  describe('chapters variant', () => {
    it('keeps the same nav, list and link markup', () => {
      const host = render(items, 'chapters');
      expect(host.querySelector('nav')?.getAttribute('aria-label')).toBe(
        'Contents',
      );
      expect(host.querySelectorAll('nav > ol > li > a')).toHaveLength(2);
      const links = [...host.querySelectorAll('nav a')];
      expect(links.map((link) => link.getAttribute('href'))).toEqual([
        '#a',
        '#b',
      ]);
      expect(links.map((link) => link.textContent)).toEqual(['1One', '2Two']);
    });

    it('puts its own classes on the nav, list and links', () => {
      const plain = render(items);
      const chapters = render(items, 'chapters');
      const classesOf = (host: HTMLElement) =>
        ['nav', 'ol', 'a'].map((tag) => host.querySelector(tag)?.className);

      expect(classesOf(chapters)).not.toEqual(classesOf(plain));
      expect(chapters.querySelector('ol')?.className).toMatch(/listChapters/);
    });

    it('leaves the homepage markup without the chapters classes', () => {
      const host = render(items);
      expect(host.innerHTML).not.toMatch(/Chapters/);
    });
  });
});

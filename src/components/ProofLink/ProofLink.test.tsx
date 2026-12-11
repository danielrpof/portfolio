import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { InternalLink, ProofLink } from './ProofLink';

// The locale-aware link needs a router; a plain anchor keeps the markup test
// about the component's own output.
vi.mock('@/i18n/navigation', async () => {
  const { createElement } = await import('react');
  return {
    Link: (props: { href: string; className?: string; children?: unknown }) =>
      createElement('a', props),
  };
});

const HINT = 'see code in drop-tracker on GitHub (opens in a new tab)';

function anchorOf(markup: string): HTMLAnchorElement {
  const host = document.createElement('div');
  host.innerHTML = markup;
  const anchors = host.querySelectorAll('a');
  expect(anchors).toHaveLength(1);
  return anchors[0];
}

describe('ProofLink', () => {
  const anchor = anchorOf(
    renderToStaticMarkup(
      <ProofLink href="https://example.test/x" hint={HINT}>
        React
      </ProofLink>,
    ),
  );

  it('is one anchor that opens a new tab without access to the opener', () => {
    expect(anchor.getAttribute('href')).toBe('https://example.test/x');
    expect(anchor.getAttribute('target')).toBe('_blank');
    expect(anchor.getAttribute('rel')).toBe('noopener');
  });

  it('keeps the label, the hint and a hidden arrow in one inline wrapper', () => {
    expect(anchor.children).toHaveLength(1);
    const wrapper = anchor.firstElementChild as HTMLElement;
    expect(wrapper.tagName).toBe('SPAN');
    expect(wrapper.textContent).toBe(`React ${HINT}↗`);
    const arrow = wrapper.lastChild as HTMLElement;
    expect(arrow).toBe(wrapper.lastElementChild);
    expect(arrow.textContent).toBe('↗');
    expect(arrow.getAttribute('aria-hidden')).toBe('true');
  });

  it('puts the hint before the arrow, set apart from the label by a space', () => {
    const wrapper = anchor.firstElementChild as HTMLElement;
    const hint = wrapper.children[0];
    expect(wrapper.children).toHaveLength(2);
    expect(hint.hasAttribute('aria-hidden')).toBe(false);
    expect(hint.textContent).toBe(` ${HINT}`);
    expect(hint.nextElementSibling).toBe(wrapper.lastElementChild);
  });

  it('reads as the visible text followed by the hint', () => {
    const text = (anchor.textContent ?? '').replace('↗', '');
    expect(text.startsWith('React')).toBe(true);
    expect(text.endsWith(HINT)).toBe(true);
    expect(text.indexOf('React')).toBeLessThan(text.indexOf(HINT));
  });
});

describe('ProofLink with a hint that starts with a comma', () => {
  const COMMA_HINT = ', drop-tracker on GitHub (opens in a new tab)';
  const anchor = anchorOf(
    renderToStaticMarkup(
      <ProofLink href="https://example.test/x" hint={COMMA_HINT}>
        View the repository
      </ProofLink>,
    ),
  );

  it('attaches the hint to the label with no space before the comma', () => {
    expect(anchor.textContent).toBe(`View the repository${COMMA_HINT}↗`);
    expect(anchor.textContent).not.toContain(' ,');
  });
});

describe('InternalLink', () => {
  const anchor = anchorOf(
    renderToStaticMarkup(
      <InternalLink href="/projects/drop-tracker">
        Read the case study
      </InternalLink>,
    ),
  );
  const external = anchorOf(
    renderToStaticMarkup(
      <ProofLink href="https://example.test/x" hint={HINT}>
        React
      </ProofLink>,
    ),
  );

  it('renders the locale-aware link with the same class as the external link', () => {
    expect(anchor.getAttribute('href')).toBe('/projects/drop-tracker');
    expect(anchor.className).toBe(external.className);
    expect(anchor.className).not.toBe('');
  });

  it('has no new-tab attributes, no arrow and no hint', () => {
    expect(anchor.hasAttribute('target')).toBe(false);
    expect(anchor.hasAttribute('rel')).toBe(false);
    expect(anchor.querySelector('[aria-hidden]')).toBeNull();
    expect(anchor.querySelector('span')).toBeNull();
    expect(anchor.textContent).toBe('Read the case study');
  });
});

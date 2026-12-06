import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '@/messages/en.json';
import { sections } from '@/lib/sections';
import {
  NowViewingBarClient,
  type NowViewingItem,
} from './NowViewingBarClient';

const total = sections.length;
const prefix = en.NowViewing.prefix;

const items: NowViewingItem[] = sections.map(({ id, key }, i) => {
  const title = en.Sections[key].title;
  return {
    id,
    title,
    number: i + 1,
    count: `${i + 1} / ${total}`,
    name: `${prefix}: ${title}, ${i + 1} of ${total}`,
  };
});

const VIEWPORT = 800;
const LINE = VIEWPORT * 0.45;
const PAGE = 6000;
const SECTION_HEIGHT = 900;
const FIRST_SECTION_TOP = 900;

// A fake page: the hero ends at FIRST_SECTION_TOP and six sections follow. The
// island reads rects, so each element's rect is derived from `scrollY`.
const page = { scrollY: 0 };

function setScroll(scrollY: number) {
  page.scrollY = scrollY;
  Object.defineProperty(window, 'scrollY', {
    configurable: true,
    value: scrollY,
  });
}

function stubRect(el: Element, top: () => number) {
  el.getBoundingClientRect = () =>
    ({
      top: top(),
      bottom: top(),
      left: 0,
      right: 0,
      width: 100,
      height: 0,
      x: 0,
      y: top(),
      toJSON() {},
    }) as DOMRect;
}

// requestAnimationFrame is a manual queue so tests decide when a frame runs.
let frames: FrameRequestCallback[] = [];
const flushFrames = () =>
  act(() => {
    const queued = frames;
    frames = [];
    for (const callback of queued) callback(0);
  });

function scrollTo(scrollY: number) {
  setScroll(scrollY);
  act(() => {
    window.dispatchEvent(new Event('scroll'));
  });
  flushFrames();
}

// Scroll offset that puts the top of section `index` exactly on the line.
const sectionOnLine = (index: number) =>
  FIRST_SECTION_TOP + index * SECTION_HEIGHT - LINE;
const pastHero = sectionOnLine(0);
const bottom = PAGE - VIEWPORT;

function mockReducedMotion(matches: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: matches && query.includes('reduce'),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
}

function buildPage() {
  document.body.innerHTML = '';
  const marker = document.createElement('div');
  marker.setAttribute('data-hero-end', '');
  stubRect(marker, () => FIRST_SECTION_TOP - page.scrollY);
  document.body.append(marker);

  sections.forEach(({ id }, i) => {
    const section = document.createElement('section');
    section.id = id;
    stubRect(
      section,
      () => FIRST_SECTION_TOP + i * SECTION_HEIGHT - page.scrollY,
    );
    const heading = document.createElement('h2');
    heading.id = `${id}-title`;
    heading.tabIndex = -1;
    heading.textContent = en.Sections[sections[i].key].title;
    section.append(heading);
    document.body.append(section);
  });

  const outside = document.createElement('button');
  outside.id = 'outside';
  outside.textContent = 'outside';
  document.body.append(outside);
}

function renderBar() {
  return render(
    <NowViewingBarClient
      prefix={prefix}
      listLabel={en.NowViewing.listLabel}
      items={items}
    />,
    { container: document.body.appendChild(document.createElement('div')) },
  );
}

const getButton = () => screen.getByRole('button', { name: /Now viewing/ });
const getList = () => screen.getByRole('list', { name: 'Sections' });
const root = () => document.querySelector('[data-nowbar]')!;
const bar = () => root().firstElementChild as HTMLElement;

describe('NowViewingBarClient', () => {
  beforeEach(() => {
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: VIEWPORT,
    });
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      value: PAGE,
    });
    mockReducedMotion(false);
    setScroll(0);
    buildPage();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('is hidden and inert over the Hero', () => {
    renderBar();
    flushFrames();
    expect(bar().hasAttribute('inert')).toBe(true);
    expect(bar().hasAttribute('data-visible')).toBe(false);
  });

  it('names the current section from its pieces, with no aria-label and no live region', () => {
    renderBar();
    scrollTo(sectionOnLine(3));

    expect(bar().hasAttribute('inert')).toBe(false);
    const button = screen.getByRole('button', {
      name: 'Now viewing: Skills, 4 of 6',
    });
    expect(button.hasAttribute('aria-label')).toBe(false);
    expect(document.querySelector('[aria-live]')).toBeNull();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-controls')).toBe(getList().id);
  });

  it('makes the first section current as soon as the bar appears, never "0 of 6"', () => {
    renderBar();
    scrollTo(pastHero);
    expect(
      screen.getByRole('button', { name: 'Now viewing: Drop-tracker, 1 of 6' }),
    ).toBe(getButton());
  });

  it('forces the last section current at the bottom of the page', () => {
    renderBar();
    scrollTo(bottom);
    expect(
      screen.getByRole('button', { name: 'Now viewing: Contact, 6 of 6' }),
    ).toBe(getButton());
    const rows = screen.getAllByRole('link', { hidden: true });
    expect(rows).toHaveLength(total);
    expect(rows.filter((row) => row.hasAttribute('aria-current'))).toEqual([
      rows[5],
    ]);
    expect(rows[5].getAttribute('aria-current')).toBe('location');
  });

  it('keeps exactly one row current as the page scrolls', () => {
    renderBar();
    scrollTo(sectionOnLine(1));
    const current = () =>
      screen
        .getAllByRole('link', { hidden: true })
        .filter((row) => row.getAttribute('aria-current') === 'location');
    expect(current().map((row) => row.getAttribute('href'))).toEqual([
      '#how-i-work',
    ]);
    scrollTo(sectionOnLine(4));
    expect(current().map((row) => row.getAttribute('href'))).toEqual([
      '#about',
    ]);
  });

  it('opens on click and moves focus to the current row', async () => {
    const user = userEvent.setup();
    renderBar();
    scrollTo(sectionOnLine(3));
    expect(getList().hasAttribute('inert')).toBe(true);

    await user.click(getButton());

    expect(getButton().getAttribute('aria-expanded')).toBe('true');
    expect(getList().hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(
      screen.getByRole('link', { name: /Skills/ }),
    );
  });

  it('closes on Esc and puts focus on the button', async () => {
    const user = userEvent.setup();
    renderBar();
    scrollTo(sectionOnLine(3));
    await user.click(getButton());

    await user.keyboard('{Escape}');

    expect(getButton().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(getButton());
    expect(getList().hasAttribute('inert')).toBe(true);
  });

  it('closes on a pointer press outside and puts focus on the button', async () => {
    const user = userEvent.setup();
    renderBar();
    scrollTo(sectionOnLine(3));
    await user.click(getButton());

    act(() => {
      document
        .getElementById('outside')!
        .dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });

    expect(getButton().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(getButton());
  });

  it('stays open for a press inside the bar or list', async () => {
    const user = userEvent.setup();
    renderBar();
    scrollTo(sectionOnLine(3));
    await user.click(getButton());

    act(() => {
      getList().dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });

    expect(getButton().getAttribute('aria-expanded')).toBe('true');
  });

  it('closes without moving focus when focus leaves for an outside element', async () => {
    const user = userEvent.setup();
    renderBar();
    scrollTo(sectionOnLine(3));
    await user.click(getButton());
    const outside = document.getElementById('outside')!;

    act(() => outside.focus());

    expect(getButton().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(outside);
  });

  it('closes when focus leaves with no related target and no press inside', async () => {
    const user = userEvent.setup();
    renderBar();
    scrollTo(sectionOnLine(3));
    await user.click(getButton());

    // Tab to the browser chrome, or the window losing focus.
    act(() => {
      fireEvent.focusOut(screen.getByRole('link', { name: /Skills/ }), {
        relatedTarget: null,
      });
    });

    expect(getButton().getAttribute('aria-expanded')).toBe('false');
  });

  it('lets the button close the list when its press blurs the row with no related target', async () => {
    const user = userEvent.setup();
    renderBar();
    scrollTo(sectionOnLine(3));
    await user.click(getButton());
    expect(getButton().getAttribute('aria-expanded')).toBe('true');

    // Safari and Firefox on macOS: the button takes no focus, so pressing it
    // blurs the focused row with a null relatedTarget before the click.
    act(() => {
      fireEvent.pointerDown(getButton());
      fireEvent.focusOut(screen.getByRole('link', { name: /Skills/ }), {
        relatedTarget: null,
      });
    });
    expect(getButton().getAttribute('aria-expanded')).toBe('true');

    act(() => {
      fireEvent.click(getButton());
    });
    expect(getButton().getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps the list open while focus moves between rows', async () => {
    const user = userEvent.setup();
    renderBar();
    scrollTo(sectionOnLine(0));
    await user.click(getButton());

    await user.tab();

    expect(getButton().getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(
      screen.getByRole('link', { name: /How I work/ }),
    );
  });

  it('closes on a row pick and focuses that section heading', async () => {
    const user = userEvent.setup();
    renderBar();
    scrollTo(sectionOnLine(3));
    await user.click(getButton());

    await user.click(screen.getByRole('link', { name: /How I work/ }));
    flushFrames();

    expect(getButton().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(
      document.getElementById('how-i-work-title'),
    );
  });

  it('closes the list when the bar hides', async () => {
    const user = userEvent.setup();
    renderBar();
    scrollTo(sectionOnLine(3));
    await user.click(getButton());
    expect(getButton().getAttribute('aria-expanded')).toBe('true');

    scrollTo(0);

    expect(getButton().getAttribute('aria-expanded')).toBe('false');
    expect(getList().hasAttribute('inert')).toBe(true);
    expect(bar().hasAttribute('data-visible')).toBe(false);
  });

  it('hides in the same frame under reduced motion', () => {
    mockReducedMotion(true);
    renderBar();
    scrollTo(pastHero);
    expect(bar().hasAttribute('inert')).toBe(false);

    scrollTo(0);

    expect(bar().hasAttribute('inert')).toBe(true);
    expect(bar().hasAttribute('data-shown')).toBe(false);
  });

  it('keeps the bar interactive until the exit transition ends', () => {
    renderBar();
    scrollTo(pastHero);
    scrollTo(0);

    expect(bar().hasAttribute('data-visible')).toBe(false);
    expect(bar().hasAttribute('inert')).toBe(false);
    expect(bar().hasAttribute('data-shown')).toBe(true);

    act(() => {
      const event = new Event('transitionend', { bubbles: true });
      Object.assign(event, { propertyName: 'transform' });
      bar().dispatchEvent(event);
    });

    expect(bar().hasAttribute('inert')).toBe(true);
  });

  it('swaps the label only when the section changes while the bar is shown', () => {
    renderBar();
    scrollTo(sectionOnLine(2));
    const name = () =>
      document.querySelector('[data-nowbar] button span[class*="name"]')!;
    expect(name().hasAttribute('data-swap')).toBe(false);

    scrollTo(sectionOnLine(3));
    expect(name().hasAttribute('data-swap')).toBe(true);
    expect(name().textContent).toBe('Skills');
  });

  it('drives progress with transforms only', () => {
    renderBar();
    scrollTo((PAGE - VIEWPORT) / 2);
    const fill = document.querySelector<HTMLElement>('[class*="fill"]')!;
    const knob = document.querySelector<HTMLElement>('[class*="knob"]')!;

    expect(fill.style.transform).toBe('scaleX(0.5)');
    expect(knob.style.transform).toMatch(/^translate\(.*px, -50%\)$/);
    expect(fill.style.width).toBe('');
    expect(knob.style.left).toBe('');
  });
});

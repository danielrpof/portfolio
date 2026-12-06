import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SectionShell } from '@/components/SectionShell/SectionShell';
import { EntranceEffects } from './EntranceEffects';

const html = () => document.documentElement;
const masks = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[data-entrance-mask]'));
const sectionOf = (element: Element) => element.closest('[data-entrance]');

function renderPage() {
  return render(
    <>
      <a href="#skills">Skills</a>
      <a href="#%3Cimg%3E">Crafted</a>
      <a href="#unknown">Unknown</a>
      <SectionShell id="drop-tracker" title="Drop Tracker" intro="One" />
      <SectionShell id="how-i-work" title="How I work" intro="Two" />
      <SectionShell id="skills" title="Skills" intro="Three" />
      <EntranceEffects />
    </>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('EntranceEffects with the motion gate on', () => {
  it('observes the three masks and announces itself with data-motion-ready', () => {
    html().setAttribute('data-motion', '');
    renderPage();

    expect(globalThis.__io.instances).toHaveLength(1);
    const [observer] = globalThis.__io.instances;
    expect([...observer.observed]).toEqual(masks());
    expect(observer.options.rootMargin).toBe('0px 0px -10% 0px');
    expect(html().hasAttribute('data-motion-ready')).toBe(true);
  });

  it('marks only an intersecting entry seen, then stops observing it', () => {
    html().setAttribute('data-motion', '');
    renderPage();
    const [first, second, third] = masks();

    globalThis.__io.trigger([{ target: second, isIntersecting: true }]);

    expect(sectionOf(second)?.hasAttribute('data-seen')).toBe(true);
    expect(sectionOf(first)?.hasAttribute('data-seen')).toBe(false);
    expect(sectionOf(third)?.hasAttribute('data-seen')).toBe(false);
    const [observer] = globalThis.__io.instances;
    expect(observer.observed.has(second)).toBe(false);
    expect(observer.observed.size).toBe(2);
  });

  it('marks a section fully above the viewport seen, but not one below it', () => {
    html().setAttribute('data-motion', '');
    renderPage();
    const [first, second] = masks();

    globalThis.__io.trigger([
      {
        target: first,
        isIntersecting: false,
        boundingClientRect: { top: -200, bottom: -40 },
        rootBounds: { top: 0, bottom: 720 },
      },
      {
        target: second,
        isIntersecting: false,
        boundingClientRect: { top: 900, bottom: 960 },
        rootBounds: { top: 0, bottom: 720 },
      },
    ]);

    expect(sectionOf(first)?.hasAttribute('data-seen')).toBe(true);
    expect(sectionOf(second)?.hasAttribute('data-seen')).toBe(false);
  });

  it('sweeps masks that jumped from below to above without being reported', () => {
    html().setAttribute('data-motion', '');
    renderPage();
    const [first, second, third] = masks();
    const rect = (bottom: number) => () =>
      ({ top: bottom - 100, bottom, height: 100 }) as DOMRect;
    first.getBoundingClientRect = rect(-300);
    second.getBoundingClientRect = rect(-60);
    third.getBoundingClientRect = rect(500);

    // Only the third mask is reported (a deep link landed on it).
    globalThis.__io.trigger([{ target: third, isIntersecting: true }]);

    expect(sectionOf(first)?.hasAttribute('data-seen')).toBe(true);
    expect(sectionOf(second)?.hasAttribute('data-seen')).toBe(true);
    expect(sectionOf(third)?.hasAttribute('data-seen')).toBe(true);
    expect(globalThis.__io.instances[0].observed.size).toBe(0);
  });

  it('removes data-motion and does not throw when the observer cannot be created', () => {
    html().setAttribute('data-motion', '');
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor() {
          throw new Error('unsupported');
        }
      },
    );

    expect(() => renderPage()).not.toThrow();
    expect(html().hasAttribute('data-motion')).toBe(false);
    expect(html().hasAttribute('data-motion-ready')).toBe(false);
  });

  it('observes masks that a later navigation adds, once each', async () => {
    html().setAttribute('data-motion', '');
    renderPage();
    const [observer] = globalThis.__io.instances;
    expect(observer.observed.size).toBe(3);

    const later = render(
      <SectionShell id="contact" title="Contact" intro="Four" />,
    );
    const [added] = Array.from(
      later.container.querySelectorAll('[data-entrance-mask]'),
    );

    await waitFor(() => expect(observer.observed.has(added)).toBe(true));
    expect(observer.observed.size).toBe(4);
    expect(globalThis.__io.instances).toHaveLength(1);

    // A seen mask is not picked up again by a later mutation.
    globalThis.__io.trigger([{ target: added, isIntersecting: true }]);
    document.body.append(document.createElement('div'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(observer.observed.has(added)).toBe(false);
  });

  it('stops observing masks once a page has unmounted', async () => {
    html().setAttribute('data-motion', '');
    renderPage();
    const [observer] = globalThis.__io.instances;
    const later = render(
      <SectionShell id="contact" title="Contact" intro="Four" />,
    );
    await waitFor(() => expect(observer.observed.size).toBe(4));

    later.unmount();
    document.body.append(document.createElement('div'));

    await waitFor(() => expect(observer.observed.size).toBe(3));
  });

  it('disconnects the observer on unmount', () => {
    html().setAttribute('data-motion', '');
    const { unmount } = renderPage();
    unmount();
    expect(globalThis.__io.instances[0].disconnected).toBe(true);
  });
});

describe('EntranceEffects without the motion gate', () => {
  it('creates no observer', () => {
    renderPage();
    expect(globalThis.__io.instances).toHaveLength(0);
    expect(html().hasAttribute('data-motion-ready')).toBe(false);
  });
});

describe('registry anchor focus', () => {
  it('moves focus to the section heading for a registry hash', async () => {
    renderPage();
    const user = userEvent.setup();

    await user.click(document.querySelector('a[href="#skills"]')!);

    await waitFor(() =>
      expect(document.activeElement).toBe(
        document.getElementById('skills-title'),
      ),
    );
  });

  it.each([
    ['ctrl', { ctrlKey: true }],
    ['meta', { metaKey: true }],
    ['shift', { shiftKey: true }],
    ['alt', { altKey: true }],
    ['a non-primary button', { button: 1 }],
  ])('leaves focus alone for a %s click', async (_name, init) => {
    renderPage();
    const anchor =
      document.querySelector<HTMLAnchorElement>('a[href="#skills"]')!;

    fireEvent.click(anchor, init);
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(document.activeElement).not.toBe(
      document.getElementById('skills-title'),
    );
  });

  it('leaves focus alone when the click was default-prevented', async () => {
    renderPage();
    const anchor =
      document.querySelector<HTMLAnchorElement>('a[href="#skills"]')!;
    anchor.addEventListener('click', (event) => event.preventDefault());

    fireEvent.click(anchor);
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(document.activeElement).not.toBe(
      document.getElementById('skills-title'),
    );
  });

  it('leaves focus alone for a link that opens in another tab', async () => {
    renderPage();
    const anchor =
      document.querySelector<HTMLAnchorElement>('a[href="#skills"]')!;
    anchor.target = '_blank';

    fireEvent.click(anchor);
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(document.activeElement).not.toBe(
      document.getElementById('skills-title'),
    );
  });

  it.each(['#%3Cimg%3E', '#unknown'])(
    'ignores the hash %s without throwing',
    async (href) => {
      renderPage();
      const user = userEvent.setup();
      const anchor = document.querySelector<HTMLAnchorElement>(
        `a[href="${href}"]`,
      )!;

      await user.click(anchor);
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(document.activeElement).toBe(anchor);
    },
  );
});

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
      <a href="#bugs">Bugs</a>
      <SectionShell id="drop-tracker" title="Drop Tracker" intro="One" />
      <SectionShell id="how-i-work" title="How I work" intro="Two" />
      <SectionShell id="skills" title="Skills" intro="Three" />
      <section id="bugs" aria-labelledby="bugs-title">
        <h2 id="bugs-title" tabIndex={-1}>
          Bugs
        </h2>
      </section>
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

describe('EntranceEffects pipeline run-through', () => {
  const figure = () => document.querySelector('figure')!;
  const canvas = () => document.querySelector('[data-pipe-canvas]')!;
  const renderWithCanvas = () =>
    render(
      <>
        <SectionShell id="drop-tracker" title="Drop Tracker" intro="One" />
        <figure>
          <div data-pipe-canvas="" />
          <ul>
            <li>stage</li>
          </ul>
        </figure>
        <EntranceEffects />
      </>,
    );

  it('creates a second observer for the canvas that reports every 1/40 up to 0.35 and beyond', () => {
    html().setAttribute('data-motion', '');
    renderWithCanvas();

    expect(globalThis.__io.instances).toHaveLength(2);
    const [masks, canvasObserver] = globalThis.__io.instances;
    expect(masks.options.rootMargin).toBe('0px 0px -10% 0px');
    const steps = canvasObserver.thresholds;
    expect(steps).toContain(0.35);
    expect(steps[0]).toBe(0);
    expect(steps.at(-1)).toBe(1);
    expect(steps.length).toBeGreaterThan(20);
    expect([...canvasObserver.observed]).toEqual([canvas()]);
  });

  it('does not start the run below 35% and starts it once at 35%', () => {
    html().setAttribute('data-motion', '');
    renderWithCanvas();
    const [, canvasObserver] = globalThis.__io.instances;

    globalThis.__io.trigger(
      [{ target: canvas(), isIntersecting: true, intersectionRatio: 0.2 }],
      1,
    );
    expect(figure().hasAttribute('data-run')).toBe(false);
    expect(canvasObserver.observed.has(canvas())).toBe(true);

    globalThis.__io.trigger(
      [{ target: canvas(), isIntersecting: true, intersectionRatio: 0.35 }],
      1,
    );
    expect(figure().hasAttribute('data-run')).toBe(true);
    expect(canvasObserver.observed.has(canvas())).toBe(false);
  });

  it('starts the run on a short viewport that can never show 35% of the canvas', () => {
    html().setAttribute('data-motion', '');
    renderWithCanvas();
    const tall = (ratio: number) => [
      {
        target: canvas(),
        isIntersecting: true,
        intersectionRatio: ratio,
        boundingClientRect: { top: 0, bottom: 650, height: 650 },
        rootBounds: { top: 0, bottom: 180, height: 180 },
      },
    ];

    // 180 / 650 is at most 0.277, so 80% of the viewport (0.22 of the canvas)
    // is what counts. 0.2 is not enough yet.
    globalThis.__io.trigger(tall(0.2), 1);
    expect(figure().hasAttribute('data-run')).toBe(false);

    globalThis.__io.trigger(tall(0.225), 1);
    expect(figure().hasAttribute('data-run')).toBe(true);
  });

  it('still needs 35% when the viewport is taller than the canvas', () => {
    html().setAttribute('data-motion', '');
    renderWithCanvas();

    globalThis.__io.trigger(
      [
        {
          target: canvas(),
          isIntersecting: true,
          intersectionRatio: 0.3,
          boundingClientRect: { top: 0, bottom: 400, height: 400 },
          rootBounds: { top: 0, bottom: 900, height: 900 },
        },
      ],
      1,
    );

    expect(figure().hasAttribute('data-run')).toBe(false);
  });

  it('never removes the run flag when the canvas leaves view', () => {
    html().setAttribute('data-motion', '');
    renderWithCanvas();

    globalThis.__io.trigger(
      [{ target: canvas(), isIntersecting: true, intersectionRatio: 0.6 }],
      1,
    );
    globalThis.__io.trigger(
      [{ target: canvas(), isIntersecting: false, intersectionRatio: 0 }],
      1,
    );

    expect(figure().hasAttribute('data-run')).toBe(true);
  });

  it('marks a canvas wholly above the viewport run, but not one below it', () => {
    html().setAttribute('data-motion', '');
    renderWithCanvas();

    globalThis.__io.trigger(
      [
        {
          target: canvas(),
          isIntersecting: false,
          boundingClientRect: { top: 1200, bottom: 1600 },
          rootBounds: { top: 0, bottom: 720 },
        },
      ],
      1,
    );
    expect(figure().hasAttribute('data-run')).toBe(false);

    globalThis.__io.trigger(
      [
        {
          target: canvas(),
          isIntersecting: false,
          boundingClientRect: { top: -500, bottom: -100 },
          rootBounds: { top: 0, bottom: 720 },
        },
      ],
      1,
    );
    expect(figure().hasAttribute('data-run')).toBe(true);
  });

  it.each([
    ['the heading mask observer', 0],
    ['the canvas observer', 1],
  ])(
    'sweeps a canvas that jumped above the viewport when %s reports',
    (_name, observer) => {
      html().setAttribute('data-motion', '');
      renderWithCanvas();
      canvas().getBoundingClientRect = () =>
        ({ top: -500, bottom: -100, height: 400 }) as DOMRect;

      // Only a heading mask is reported; the canvas was skipped by a jump.
      globalThis.__io.trigger(
        [{ target: masks()[0], isIntersecting: true }],
        observer,
      );

      expect(figure().hasAttribute('data-run')).toBe(true);
    },
  );

  it('observes a canvas that a later navigation adds, once', async () => {
    html().setAttribute('data-motion', '');
    renderPage();
    expect(globalThis.__io.instances).toHaveLength(1);

    const later = render(
      <figure>
        <div data-pipe-canvas="" />
      </figure>,
    );
    const added = later.container.querySelector('[data-pipe-canvas]')!;

    await waitFor(() => expect(globalThis.__io.instances).toHaveLength(2));
    const [, canvasObserver] = globalThis.__io.instances;
    expect(canvasObserver.observed.has(added)).toBe(true);

    document.body.append(document.createElement('div'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(globalThis.__io.instances).toHaveLength(2);
    expect(canvasObserver.observed.size).toBe(1);
  });

  it('stops observing a canvas once its page has unmounted', async () => {
    html().setAttribute('data-motion', '');
    renderPage();
    const later = render(
      <figure>
        <div data-pipe-canvas="" />
      </figure>,
    );
    await waitFor(() => expect(globalThis.__io.instances).toHaveLength(2));
    const [, canvasObserver] = globalThis.__io.instances;
    expect(canvasObserver.observed.size).toBe(1);

    later.unmount();
    document.body.append(document.createElement('div'));

    await waitFor(() => expect(canvasObserver.observed.size).toBe(0));
  });

  it('creates no second observer on a page without a canvas', () => {
    html().setAttribute('data-motion', '');
    renderPage();

    expect(globalThis.__io.instances).toHaveLength(1);
  });

  it('disconnects the canvas observer on unmount', () => {
    html().setAttribute('data-motion', '');
    const { unmount } = renderWithCanvas();
    unmount();

    expect(globalThis.__io.instances[1].disconnected).toBe(true);
  });

  it('creates no observer and sets no flag without the motion gate', () => {
    renderWithCanvas();

    expect(globalThis.__io.instances).toHaveLength(0);
    expect(figure().hasAttribute('data-run')).toBe(false);
  });

  it('removes the motion gate when the canvas observer cannot be created', () => {
    html().setAttribute('data-motion', '');
    const Real = globalThis.IntersectionObserver;
    let created = 0;
    vi.stubGlobal(
      'IntersectionObserver',
      class extends (Real as unknown as new (
        ...args: ConstructorParameters<typeof IntersectionObserver>
      ) => IntersectionObserver) {
        constructor(
          ...args: ConstructorParameters<typeof IntersectionObserver>
        ) {
          created += 1;
          if (created === 2) throw new Error('unsupported');
          super(...args);
        }
      },
    );

    expect(() => renderWithCanvas()).not.toThrow();
    expect(html().hasAttribute('data-motion')).toBe(false);
    expect(html().hasAttribute('data-motion-ready')).toBe(false);
    expect(figure().hasAttribute('data-run')).toBe(false);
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

  it('moves focus to a case study chapter heading for a chapter hash', async () => {
    renderPage();
    const user = userEvent.setup();

    await user.click(document.querySelector('a[href="#bugs"]')!);

    await waitFor(() =>
      expect(document.activeElement).toBe(
        document.getElementById('bugs-title'),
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

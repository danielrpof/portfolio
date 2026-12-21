import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoMedia, type DemoSource } from '@/lib/demo-media';
import { StubIntersectionObserver } from '../../../tests/setup';
import { DemoVideo } from './DemoVideo';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

const props = {
  sources: demoMedia.sources as readonly DemoSource[],
  posterSrc: `/_next/image?url=${encodeURIComponent(demoMedia.poster.src)}&w=1200&q=75`,
  title: 'Demo title',
  label: 'Demo recording coming soon',
  errorText: 'The video could not load.',
  placeholder: true,
};

let container: HTMLDivElement;
let root: Root | undefined;

function mount(overrides: Partial<typeof props> = {}) {
  root = createRoot(container);
  act(() => root?.render(<DemoVideo {...props} {...overrides} />));
}

const video = () => container.querySelector('video') as HTMLVideoElement;
const label = () => container.querySelector<HTMLElement>('span[aria-hidden]');
const status = () => container.querySelector<HTMLElement>('[role="status"]');
const observer = () => StubIntersectionObserver.instances[0];

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.append(container);
});

afterEach(() => {
  vi.restoreAllMocks();
  if (root) act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
});

describe('DemoVideo', () => {
  it('renders a native player with no poster in the server markup', () => {
    const markup = renderToStaticMarkup(<DemoVideo {...props} />);
    expect(markup).not.toContain('poster');
    expect(markup).toContain('controls');
    expect(markup).toContain('preload="none"');
    expect(markup.toLowerCase()).toContain('playsinline');
    for (const name of ['autoplay', 'loop', 'muted']) {
      expect(markup).not.toContain(name);
    }
    expect(markup).toContain('type="video/webm"');
    expect(markup).toContain(`>${props.label}<`);
  });

  it('names the video with its title and marks it as a placeholder', () => {
    mount();
    expect(video().getAttribute('title')).toBe(props.title);
    expect(video().hasAttribute('data-placeholder')).toBe(true);
    expect(video().querySelector('source')?.getAttribute('src')).toBe(
      props.sources[0].src,
    );
  });

  it('renders exactly one source, with its type, for the stand-in data', () => {
    mount();
    const sources = [...video().querySelectorAll('source')];
    expect(sources).toHaveLength(1);
    expect(sources[0].getAttribute('src')).toBe(demoMedia.sources[0].src);
    expect(sources[0].getAttribute('type')).toBe(demoMedia.sources[0].type);
  });

  it('renders one source per entry, in the given order, each with its type', () => {
    const both: readonly DemoSource[] = [
      { src: '/demo/clip.mp4', type: 'video/mp4' },
      { src: '/demo/clip.webm', type: 'video/webm' },
    ];
    mount({ sources: both });
    const sources = [...video().querySelectorAll('source')];
    expect(
      sources.map((s) => [s.getAttribute('src'), s.getAttribute('type')]),
    ).toEqual([
      ['/demo/clip.mp4', 'video/mp4'],
      ['/demo/clip.webm', 'video/webm'],
    ]);
    expect(video().getAttribute('preload')).toBe('none');
  });

  it('has no poster after mount and watches the slot with a 400px margin', () => {
    mount();
    expect(video().hasAttribute('poster')).toBe(false);
    expect(StubIntersectionObserver.instances).toHaveLength(1);
    expect(observer().rootMargin).toBe('400px 0px');
    expect(observer().observed.has(video())).toBe(true);
  });

  it('keeps waiting while the slot is far away', () => {
    mount();
    act(() => observer().fire([{ target: video(), isIntersecting: false }]));
    expect(video().hasAttribute('poster')).toBe(false);
    expect(observer().disconnected).toBe(false);
  });

  it('sets the poster once the slot comes near, then stops watching', () => {
    mount();
    act(() => observer().fire([{ target: video(), isIntersecting: true }]));
    expect(video().getAttribute('poster')).toBe(props.posterSrc);
    expect(observer().disconnected).toBe(true);
  });

  it('hides the label on the first play', () => {
    mount();
    expect(label()?.hidden).toBe(false);
    act(() => {
      video().dispatchEvent(new Event('play'));
    });
    expect(label()?.hidden).toBe(true);
  });

  it('shows the failure line when the video fails', () => {
    mount();
    // The live region is in the page from the start, empty, so a screen reader
    // announces the text when it arrives.
    expect(status()?.hidden).toBe(false);
    expect(status()?.textContent).toBe('');
    act(() => {
      video().dispatchEvent(new Event('error'));
    });
    expect(status()?.hidden).toBe(false);
    expect(status()?.textContent).toBe(props.errorText);
    expect(label()?.hidden).toBe(true);
  });

  it('shows the failure line when only the source fails, though that event does not bubble', () => {
    mount();
    const source = video().querySelector('source') as HTMLSourceElement;
    act(() => {
      source.dispatchEvent(new Event('error', { bubbles: false }));
    });
    expect(status()?.hidden).toBe(false);
    expect(status()?.textContent).toBe(props.errorText);
  });

  it('draws no label and no marker when it is not a placeholder', () => {
    mount({ placeholder: false });
    expect(label()).toBeNull();
    expect(video().hasAttribute('data-placeholder')).toBe(false);
    expect(status()).not.toBeNull();
  });

  it('stops watching and listening when it unmounts', () => {
    mount();
    const element = video();
    act(() => root?.unmount());
    root = undefined;
    expect(observer().disconnected).toBe(true);
    // Nothing is left to react to a late event on the detached element.
    expect(() => element.dispatchEvent(new Event('error'))).not.toThrow();
  });

  it('survives the development double run of its effect', () => {
    root = createRoot(container);
    act(() =>
      root?.render(
        <StrictMode>
          <DemoVideo {...props} />
        </StrictMode>,
      ),
    );
    const live = StubIntersectionObserver.instances.at(-1);
    act(() => live?.fire([{ target: video(), isIntersecting: true }]));
    expect(video().getAttribute('poster')).toBe(props.posterSrc);
  });
});

describe('DemoVideo state reached before hydration', () => {
  // The element can already be playing, or already have failed, by the time the
  // island hydrates. The stubs are in place before the render, so the effect
  // reads them the way it would read the real element.
  // jsdom has no `error` getter, so that one is defined for the test and
  // removed again.
  const defined: string[] = [];
  const stub = (
    property: 'paused' | 'error' | 'networkState',
    value: unknown,
  ) => {
    if (Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, property)) {
      vi.spyOn(HTMLMediaElement.prototype, property, 'get').mockReturnValue(
        value as never,
      );
      return;
    }
    Object.defineProperty(HTMLMediaElement.prototype, property, {
      configurable: true,
      get: () => value,
    });
    defined.push(property);
  };

  afterEach(() => {
    for (const property of defined.splice(0)) {
      Reflect.deleteProperty(HTMLMediaElement.prototype, property);
    }
  });

  it('hides the label when the video was already playing', () => {
    stub('paused', false);
    mount();
    expect(label()?.hidden).toBe(true);
    expect(status()?.textContent).toBe('');
  });

  it('shows the failure line when the video had already errored', () => {
    stub('error', { code: 4 });
    mount();
    expect(status()?.textContent).toBe(props.errorText);
    expect(label()?.hidden).toBe(true);
  });

  it('shows the failure line when no usable source was left', () => {
    stub('networkState', HTMLMediaElement.NETWORK_NO_SOURCE);
    mount();
    expect(status()?.textContent).toBe(props.errorText);
    expect(label()?.hidden).toBe(true);
  });

  it('shows the label and an empty failure line for a video that has not started', () => {
    mount();
    expect(label()?.hidden).toBe(false);
    expect(status()?.textContent).toBe('');
  });
});

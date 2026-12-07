import { act, StrictMode, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NEEDLE_DROP_ATTR,
  NEEDLE_DROP_BACKSTOP_MS,
  NEEDLE_DROP_FLAG,
} from '@/lib/motion-gate';
import { NeedleDropEnd } from './NeedleDropEnd';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

const html = () => document.documentElement;
const flag = () => sessionStorage.getItem(NEEDLE_DROP_FLAG);
const playing = () => html().hasAttribute(NEEDLE_DROP_ATTR);
const flushMicrotasks = () => Promise.resolve();

let container: HTMLDivElement;
let root: Root | undefined;

function mount(node: ReactNode = <NeedleDropEnd />) {
  root = createRoot(container);
  act(() => root?.render(node));
}

function unmount() {
  act(() => root?.unmount());
  root = undefined;
}

// An element standing in for the notification dot, or any other element.
function element(last: boolean) {
  const node = document.createElement('span');
  if (last) node.setAttribute('data-needle-last', '');
  document.body.append(node);
  return node;
}

const animationEnd = (target: Element) =>
  target.dispatchEvent(new Event('animationend', { bubbles: true }));

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  // queueMicrotask stays real, so the unmount path can be awaited.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  sessionStorage.clear();
  container = document.createElement('div');
  document.body.append(container);
});

afterEach(() => {
  if (root) unmount();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('NeedleDropEnd while the drop plays', () => {
  beforeEach(() => {
    html().setAttribute(NEEDLE_DROP_ATTR, '');
  });

  it('ends the drop when the last animated element finishes', () => {
    const dot = element(true);
    mount();
    expect(playing()).toBe(true);

    animationEnd(dot);

    expect(playing()).toBe(false);
    expect(flag()).toBe('1');
  });

  it('ignores an animation ending on any other element', () => {
    const other = element(false);
    mount();

    animationEnd(other);

    expect(playing()).toBe(true);
    expect(flag()).toBeNull();
  });

  it('ends the drop at the 2800ms backstop, not before', () => {
    element(true);
    mount();
    expect(NEEDLE_DROP_BACKSTOP_MS).toBe(2800);

    vi.advanceTimersByTime(2799);
    expect(playing()).toBe(true);
    expect(flag()).toBeNull();

    vi.advanceTimersByTime(1);
    expect(playing()).toBe(false);
    expect(flag()).toBe('1');
  });

  it('still ends the drop at the backstop when no element pulses', () => {
    mount();
    expect(document.querySelector('[data-needle-last]')).toBeNull();

    vi.advanceTimersByTime(NEEDLE_DROP_BACKSTOP_MS);

    expect(playing()).toBe(false);
    expect(flag()).toBe('1');
  });

  describe('in a tab opened in the background', () => {
    let hidden: boolean;
    const setHidden = (value: boolean) => {
      hidden = value;
      document.dispatchEvent(new Event('visibilitychange'));
    };

    beforeEach(() => {
      hidden = true;
      vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    });

    it('does not spend the drop while the tab is hidden', () => {
      mount();

      vi.advanceTimersByTime(NEEDLE_DROP_BACKSTOP_MS * 10);

      expect(playing()).toBe(true);
      expect(flag()).toBeNull();
    });

    it('arms the backstop once the tab is shown', () => {
      mount();
      vi.advanceTimersByTime(NEEDLE_DROP_BACKSTOP_MS * 10);

      setHidden(false);
      vi.advanceTimersByTime(NEEDLE_DROP_BACKSTOP_MS - 1);
      expect(playing()).toBe(true);

      vi.advanceTimersByTime(1);
      expect(playing()).toBe(false);
      expect(flag()).toBe('1');
    });

    it('arms the backstop only once across repeated tab switches', () => {
      mount();
      setHidden(false);
      vi.advanceTimersByTime(NEEDLE_DROP_BACKSTOP_MS - 100);
      setHidden(true);
      setHidden(false);

      vi.advanceTimersByTime(100);

      expect(playing()).toBe(false);
    });

    it('stops listening for tab switches when the hero unmounts', async () => {
      const remove = vi.spyOn(document, 'removeEventListener');
      mount();

      unmount();
      await flushMicrotasks();

      expect(remove).toHaveBeenCalledWith(
        'visibilitychange',
        expect.any(Function),
      );
    });
  });

  it('ends the drop after a microtask when the hero unmounts', async () => {
    mount();

    unmount();
    expect(playing()).toBe(true);
    await flushMicrotasks();

    expect(playing()).toBe(false);
    expect(flag()).toBe('1');
  });

  it('survives the development double run and ends on the later animationend', async () => {
    const dot = element(true);
    mount(
      <StrictMode>
        <NeedleDropEnd />
      </StrictMode>,
    );
    await flushMicrotasks();
    await flushMicrotasks();

    expect(playing()).toBe(true);
    expect(flag()).toBeNull();

    animationEnd(dot);

    expect(playing()).toBe(false);
    expect(flag()).toBe('1');
  });

  it('removes the attribute even when storage refuses the write', () => {
    const setItem = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('blocked');
      });
    const dot = element(true);
    mount();

    expect(() => animationEnd(dot)).not.toThrow();

    expect(setItem).toHaveBeenCalledWith(NEEDLE_DROP_FLAG, '1');
    expect(playing()).toBe(false);
    expect(flag()).toBeNull();
  });

  it('stops listening once the hero unmounts', async () => {
    const dot = element(true);
    mount();
    unmount();
    await flushMicrotasks();
    sessionStorage.clear();
    html().setAttribute(NEEDLE_DROP_ATTR, '');

    animationEnd(dot);
    vi.advanceTimersByTime(NEEDLE_DROP_BACKSTOP_MS);

    expect(playing()).toBe(true);
    expect(flag()).toBeNull();
  });
});

describe('NeedleDropEnd when the drop never started', () => {
  it('adds no listener, runs no timer and writes no flag', async () => {
    const addListener = vi.spyOn(document, 'addEventListener');
    const dot = element(true);
    mount();

    expect(
      addListener.mock.calls.some(([type]) => type === 'animationend'),
    ).toBe(false);
    animationEnd(dot);
    vi.advanceTimersByTime(3000);
    unmount();
    await flushMicrotasks();

    expect(flag()).toBeNull();
    expect(playing()).toBe(false);
  });
});

// Shared jsdom stubs. jsdom lacks these browser APIs, and the entrance code
// needs them. Each global is defined only when missing, and every file here is
// safe to load in the `node` environment some tests opt into.
import { afterEach } from 'vitest';

type StubEntry = {
  target: Element;
  isIntersecting: boolean;
  intersectionRatio?: number;
  boundingClientRect?: Partial<DOMRectReadOnly>;
  rootBounds?: Partial<DOMRectReadOnly> | null;
};

export class StubIntersectionObserver {
  static instances: StubIntersectionObserver[] = [];

  readonly observed = new Set<Element>();
  disconnected = false;
  readonly root = null;
  readonly rootMargin: string;
  readonly thresholds: readonly number[];

  constructor(
    private readonly callback: IntersectionObserverCallback,
    readonly options: IntersectionObserverInit = {},
  ) {
    this.rootMargin = options.rootMargin ?? '0px';
    this.thresholds = [options.threshold ?? 0].flat();
    StubIntersectionObserver.instances.push(this);
  }

  observe(target: Element) {
    this.observed.add(target);
  }

  unobserve(target: Element) {
    this.observed.delete(target);
  }

  disconnect() {
    this.observed.clear();
    this.disconnected = true;
  }

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  fire(entries: StubEntry[]) {
    this.callback(
      entries.map((entry) => ({
        boundingClientRect: { top: 0, bottom: 0 },
        rootBounds: { top: 0, bottom: 800 },
        intersectionRatio: entry.isIntersecting ? 1 : 0,
        intersectionRect: {},
        time: 0,
        ...entry,
      })) as unknown as IntersectionObserverEntry[],
      this as unknown as IntersectionObserver,
    );
  }
}

type IntersectionHelper = {
  readonly instances: StubIntersectionObserver[];
  // Delivers entries to the most recent observer (or the one at `index`).
  trigger(entries: StubEntry[], index?: number): void;
};

declare global {
  var __io: IntersectionHelper;
}

if (!('IntersectionObserver' in globalThis)) {
  Object.defineProperty(globalThis, 'IntersectionObserver', {
    configurable: true,
    writable: true,
    value: StubIntersectionObserver,
  });
}

globalThis.__io = {
  get instances() {
    return StubIntersectionObserver.instances;
  },
  trigger(entries, index) {
    const list = StubIntersectionObserver.instances;
    const observer = list[index ?? list.length - 1];
    if (!observer) throw new Error('No IntersectionObserver was created');
    observer.fire(entries);
  },
};

if (!('ResizeObserver' in globalThis)) {
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    writable: true,
    value: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
}

if (typeof window !== 'undefined') {
  if (typeof window.matchMedia !== 'function') {
    // Tests override this to simulate (prefers-reduced-motion: reduce).
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: () => ({
        matches: false,
        addEventListener() {},
        removeEventListener() {},
      }),
    });
  }

  if (typeof window.requestAnimationFrame !== 'function') {
    Object.defineProperty(window, 'requestAnimationFrame', {
      configurable: true,
      writable: true,
      value: (callback: FrameRequestCallback) =>
        setTimeout(() => callback(Date.now()), 0) as unknown as number,
    });
    Object.defineProperty(window, 'cancelAnimationFrame', {
      configurable: true,
      writable: true,
      value: (handle: number) => clearTimeout(handle),
    });
  }
}

afterEach(() => {
  StubIntersectionObserver.instances.length = 0;
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    for (const name of root.getAttributeNames()) root.removeAttribute(name);
  }
});

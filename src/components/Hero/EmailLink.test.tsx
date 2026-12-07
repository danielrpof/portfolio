import { act } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmailLink } from './EmailLink';

// Made-up parts. The expected address is always built here at run time, so no
// joined address is ever written in this file.
const USER = 'jane-doe';
const DOMAIN = 'mail.test';
const joined = (user: string, domain: string) =>
  'mailto:' + user + '@' + domain;

const element = (
  <EmailLink label="Email" fallbackHref="#contact" className="link" />
);

let container: HTMLDivElement;
let root: Root | undefined;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  container.remove();
  vi.unstubAllEnvs();
});

function stubParts(user: string | undefined, domain: string | undefined) {
  vi.stubEnv('NEXT_PUBLIC_EMAIL_USER', user);
  vi.stubEnv('NEXT_PUBLIC_EMAIL_DOMAIN', domain);
}

// A client-only render, the path every edge case takes after hydration.
function clientHref() {
  act(() => {
    root = createRoot(container);
    root.render(element);
  });
  return container.querySelector('a')?.getAttribute('href');
}

describe('EmailLink with both parts set', () => {
  beforeEach(() => stubParts(USER, DOMAIN));

  it('renders the fallback href and the label on the server', () => {
    const html = renderToString(element);
    expect(html).toContain('href="#contact"');
    expect(html).toContain('>Email</a>');
    expect(html).not.toContain('mailto:');
    expect(html).not.toContain(USER);
  });

  it('hydrates without a mismatch and then links to the joined address', () => {
    container.innerHTML = renderToString(element);
    const anchor = container.querySelector('a')!;
    expect(anchor.getAttribute('href')).toBe('#contact');
    const labelBefore = anchor.textContent;
    const onRecoverableError = vi.fn();

    act(() => {
      root = hydrateRoot(container, element, { onRecoverableError });
    });

    const after = container.querySelector('a')!;
    expect(after).toBe(anchor);
    expect(after.getAttribute('href')).toBe(joined(USER, DOMAIN));
    expect(after.textContent).toBe(labelBefore);
    expect(after.textContent).toBe('Email');
    expect(after.className).toBe('link');
    expect(after.hasAttribute('target')).toBe(false);
    expect(after.hasAttribute('rel')).toBe(false);
    expect(onRecoverableError).not.toHaveBeenCalled();
  });

  it('joins the parts exactly, with nothing encoded or added', () => {
    expect(clientHref()).toBe(joined(USER, DOMAIN));
  });
});

describe('EmailLink with a missing part', () => {
  it.each([
    ['the user is unset', undefined, DOMAIN],
    ['the domain is unset', USER, undefined],
    ['both are unset', undefined, undefined],
    ['the user is empty', '', DOMAIN],
    ['the domain is empty', USER, ''],
  ])('keeps the fallback href when %s', (_, user, domain) => {
    stubParts(user, domain);
    expect(clientHref()).toBe('#contact');
    expect(container.textContent).toBe('Email');
  });
});

describe('EmailLink with an unsafe part', () => {
  const unsafe = [' ', '\t', '\n', '@', '?', '&', '#', ':', '/'];

  it.each(unsafe)('keeps the fallback href when the user holds %j', (char) => {
    stubParts('jane' + char + 'doe', DOMAIN);
    expect(clientHref()).toBe('#contact');
  });

  it.each(unsafe)(
    'keeps the fallback href when the domain holds %j',
    (char) => {
      stubParts(USER, 'mail' + char + 'test');
      expect(clientHref()).toBe('#contact');
    },
  );

  it('keeps the fallback href for a header injection attempt', () => {
    stubParts(USER, DOMAIN + '?cc=someone');
    expect(clientHref()).toBe('#contact');
  });
});

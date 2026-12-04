import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '@/messages/en.json';
import { LocaleSwitch } from './LocaleSwitch';

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/en',
  useParams: () => ({ locale: 'en' }),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
  }),
}));

function renderSwitch() {
  return render(
    <NextIntlClientProvider
      locale="en"
      messages={{ LocaleSwitch: en.LocaleSwitch }}
    >
      <LocaleSwitch />
    </NextIntlClientProvider>,
  );
}

describe('LocaleSwitch', () => {
  beforeEach(() => {
    window.location.hash = '';
  });

  afterEach(() => {
    cleanup();
    window.location.hash = '';
  });

  it('renders the current locale as non-link text with aria-current', () => {
    renderSwitch();
    const current = screen.getByText('EN');
    expect(current.tagName).toBe('SPAN');
    expect(current.getAttribute('aria-current')).toBe('true');
    expect(screen.queryByRole('link', { name: 'EN' })).toBeNull();
  });

  it('links the other locale to exactly the same path when there is no hash', () => {
    renderSwitch();
    const link = screen.getByRole('link', { name: 'ES' });
    expect(link.getAttribute('href')).toBe('/es');
    expect(link.getAttribute('lang')).toBe('es');
    expect(link.getAttribute('hreflang')).toBe('es');
  });

  it('keeps the hash and follows hashchange', () => {
    window.location.hash = '#x';
    renderSwitch();
    expect(screen.getByRole('link', { name: 'ES' }).getAttribute('href')).toBe(
      '/es#x',
    );

    act(() => {
      window.location.hash = '#y';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.getByRole('link', { name: 'ES' }).getAttribute('href')).toBe(
      '/es#y',
    );
  });

  it('writes the one-year locale preference cookie when the other locale is clicked', async () => {
    const setCookie = vi.fn();
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      get: () => '',
      set: setCookie,
    });
    // jsdom would try to navigate on a plain link click; the cookie write runs first.
    const preventNavigation = (event: Event) => event.preventDefault();
    document.addEventListener('click', preventNavigation);

    try {
      renderSwitch();
      await userEvent.click(screen.getByRole('link', { name: 'ES' }));
    } finally {
      document.removeEventListener('click', preventNavigation);
      delete (document as { cookie?: string }).cookie;
    }

    expect(setCookie).toHaveBeenCalledTimes(1);
    const written = setCookie.mock.calls[0][0] as string;
    expect(written).toContain('NEXT_LOCALE=es');
    expect(written).toContain('max-age=31536000');
    expect(written).toContain('path=/');
  });
});

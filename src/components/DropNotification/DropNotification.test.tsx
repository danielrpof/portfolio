import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createTranslator, type Locale } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { heroNotification } from '@/lib/hero-notification';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import {
  DropNotification,
  type DropNotificationProps,
} from './DropNotification';

const messages = { en, es };

// The locale the mocked server helpers report; each test sets it first.
const current = vi.hoisted(() => ({ locale: 'en' as 'en' | 'es' }));

vi.mock('next-intl/server', async () => {
  const { createTranslator: create } = await import('next-intl');
  const files = {
    en: (await import('@/messages/en.json')).default,
    es: (await import('@/messages/es.json')).default,
  };
  return {
    getLocale: async () => current.locale,
    getTranslations: async (namespace: string) =>
      create({
        locale: current.locale,
        messages: files[current.locale],
        namespace: namespace as 'Notification',
      }),
  };
});

// The body the hero builds, with the names marked as not to be translated.
function heroBody(locale: Locale) {
  const t = createTranslator({
    locale,
    messages: messages[locale],
    namespace: 'Hero',
  });
  return t.rich('notificationBody', {
    title: heroNotification.title,
    watched: heroNotification.watched,
    name: (chunks) => <span translate="no">{chunks}</span>,
  });
}

function heroProps(locale: Locale): DropNotificationProps {
  return {
    eventType: heroNotification.eventType,
    marker: heroNotification.marker,
    title: heroNotification.title,
    artist: heroNotification.artist,
    detectedAt: heroNotification.detectedAt,
    body: heroBody(locale),
    pulse: true,
  };
}

async function render(locale: Locale, props: DropNotificationProps) {
  current.locale = locale;
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(await DropNotification(props));
  const article = host.querySelector('article');
  if (!article) throw new Error('No article rendered');
  return { host, article };
}

const terms = (root: Element) =>
  Array.from(root.querySelectorAll('dt'), (dt) => dt.textContent);

describe('DropNotification, hero alert in English', () => {
  it('is an article labelled as an alert, with nothing announced or focusable', async () => {
    const { host, article } = await render('en', heroProps('en'));

    expect(host.children).toHaveLength(1);
    expect(article.getAttribute('aria-label')).toBe(
      'Guest feature alert sent by drop-tracker',
    );
    expect(host.querySelector('img, picture, svg, [style*="url("]')).toBeNull();
    expect(host.querySelector('[role="status"], [aria-live]')).toBeNull();
    expect(host.querySelector('a, button, input, [tabindex]')).toBeNull();
    expect(host.querySelector('h1, h2, h3, h4, h5, h6')).toBeNull();
  });

  it('shows the dot, the hidden marker and the untranslated title in the title row', async () => {
    const { article } = await render('en', heroProps('en'));
    const [titleRow] = article.querySelectorAll('p');
    const [dot, marker, title] = Array.from(titleRow.children);

    expect(dot.getAttribute('aria-hidden')).toBe('true');
    expect(dot.hasAttribute('data-needle-last')).toBe(true);
    expect(marker.getAttribute('aria-hidden')).toBe('true');
    expect(marker.textContent).toBe('🎤');
    expect(title.getAttribute('translate')).toBe('no');
    expect(title.textContent).toBe('Spit Propane');
  });

  it('shows the body with both names marked as not to be translated', async () => {
    const { article } = await render('en', heroProps('en'));
    const body = article.querySelectorAll('p')[1];

    expect(body.textContent).toBe(
      'Featured on Spit Propane — Gunna is on your watchlist',
    );
    expect(
      Array.from(
        body.querySelectorAll('span[translate="no"]'),
        (s) => s.textContent,
      ),
    ).toEqual(['Spit Propane', 'Gunna']);
  });

  it('lists Artist then Type, with the artist untranslated', async () => {
    const { article } = await render('en', heroProps('en'));
    const values = Array.from(article.querySelectorAll('dd'));

    expect(terms(article)).toEqual(['Artist', 'Type']);
    expect(values.map((dd) => dd.textContent)).toEqual([
      'Offset',
      'Guest feature',
    ]);
    expect(values[0].getAttribute('translate')).toBe('no');
  });

  it('ends with the detected date, the time element wrapping only the date', async () => {
    const { article } = await render('en', heroProps('en'));
    const footer = article.querySelectorAll('p')[2];
    const time = footer.querySelector('time');

    expect(footer.textContent).toBe('Detected 3 Dec 2026');
    expect(time?.getAttribute('datetime')).toBe('2026-12-03');
    expect(time?.textContent).toBe('3 Dec 2026');
  });

  it('marks the dot only when pulse is set', async () => {
    const { article } = await render('en', {
      ...heroProps('en'),
      pulse: false,
    });
    const withDefault = await render('en', {
      ...heroProps('en'),
      pulse: undefined,
    });

    expect(article.querySelector('[data-needle-last]')).toBeNull();
    expect(withDefault.article.querySelector('[data-needle-last]')).toBeNull();
  });
});

describe('DropNotification, hero alert in Spanish', () => {
  it('translates the label, the field names, the type and the footer', async () => {
    const { article } = await render('es', heroProps('es'));

    expect(article.getAttribute('aria-label')).toBe(
      'Alerta de featuring enviada por drop-tracker',
    );
    expect(terms(article)).toEqual(['Artista', 'Tipo']);
    expect(article.querySelectorAll('dd')[1].textContent).toBe('Featuring');
    expect(article.querySelectorAll('p')[1].textContent).toBe(
      'Aparece en Spit Propane — Gunna está en tu lista de seguimiento',
    );
    expect(article.querySelectorAll('p')[2].textContent).toBe(
      'Detectado el 3 dic 2026',
    );
  });
});

describe('DropNotification, optional fields', () => {
  it.each([
    ['omitted', undefined],
    ['empty', []],
  ])(
    'renders only Artist and Type when extra fields are %s',
    async (_, extraFields) => {
      const { article } = await render('en', {
        ...heroProps('en'),
        extraFields,
      });
      const groups = Array.from(article.querySelectorAll('dl > div'));

      expect(groups).toHaveLength(2);
      expect(article.querySelectorAll('dt')).toHaveLength(2);
      expect(article.querySelectorAll('dd')).toHaveLength(2);
      for (const node of article.querySelectorAll('dl > div, dt, dd')) {
        expect(node.textContent?.trim()).not.toBe('');
      }
      expect(article.querySelector('dd time')).toBeNull();
    },
  );

  it('places extra fields and the release date between Artist and Type', async () => {
    const { article } = await render('en', {
      ...heroProps('en'),
      extraFields: [{ label: 'Featuring', value: 'Gunna' }],
      releaseDate: '2026-11-13',
    });
    const time = article.querySelector('time[datetime="2026-11-13"]');

    expect(terms(article)).toEqual([
      'Artist',
      'Featuring',
      'Release date',
      'Type',
    ]);
    expect(time?.textContent).toBe('13 Nov 2026');
    expect(time?.closest('dd')).not.toBeNull();
  });

  it('names the release date in Spanish', async () => {
    const { article } = await render('es', {
      ...heroProps('es'),
      releaseDate: '2026-11-13',
    });

    expect(terms(article)).toEqual(['Artista', 'Fecha de lanzamiento', 'Tipo']);
    expect(
      article.querySelector('time[datetime="2026-11-13"]')?.textContent,
    ).toBe('13 nov 2026');
  });
});

describe('DropNotification, encoding', () => {
  it('renders a markup-looking title as literal text', async () => {
    const { article } = await render('en', {
      ...heroProps('en'),
      title: '<b>x</b>',
    });

    expect(article.querySelector('b')).toBeNull();
    expect(article.querySelector('[translate="no"]')?.textContent).toBe(
      '<b>x</b>',
    );
  });

  it('renders a markup-looking artist and extra field as literal text', async () => {
    const { article } = await render('en', {
      ...heroProps('en'),
      artist: '<img src=x>',
      extraFields: [{ label: '<i>y</i>', value: '<script>z</script>' }],
    });

    expect(article.querySelector('img, i, script')).toBeNull();
    expect(article.querySelector('dd')?.textContent).toBe('<img src=x>');
  });

  it('shows the hero values byte for byte', async () => {
    const { article } = await render('en', heroProps('en'));
    const text = article.textContent ?? '';

    for (const value of [
      heroNotification.title,
      heroNotification.artist,
      heroNotification.watched,
    ]) {
      expect(text).toContain(value);
    }
  });

  // jsdom gives import.meta.url a non-file scheme, so the path starts at the
  // repo root, where the test run starts.
  it('draws no image from its stylesheet', () => {
    const css = readFileSync(
      resolve(
        process.cwd(),
        'src/components/DropNotification/DropNotification.module.css',
      ),
      'utf8',
    );

    expect(css).not.toMatch(/url\(/i);
    expect(css).not.toMatch(/background-image/i);
    expect(css).not.toMatch(/chillax|--font-head/i);
  });
});

describe('DropNotification, per-type names', () => {
  it.each([
    ['en', 'guest_feature', 'Guest feature alert sent by drop-tracker'],
    ['en', 'new_release', 'New release alert sent by drop-tracker'],
    ['en', 'deluxe_change', 'Deluxe change alert sent by drop-tracker'],
    ['es', 'guest_feature', 'Alerta de featuring enviada por drop-tracker'],
    [
      'es',
      'new_release',
      'Alerta de nuevo lanzamiento enviada por drop-tracker',
    ],
    [
      'es',
      'deluxe_change',
      'Alerta de cambio en la edición deluxe enviada por drop-tracker',
    ],
  ] as const)(
    'names a %s %s alert after its event type',
    async (locale, eventType, name) => {
      const { article } = await render(locale, {
        ...heroProps(locale),
        eventType,
      });

      expect(article.getAttribute('aria-label')).toBe(name);
    },
  );
});

describe('DropNotification, deluxe change alert without a body', () => {
  const deluxeProps = (locale: Locale): DropNotificationProps => ({
    eventType: 'deluxe_change',
    marker: '💿',
    title: 'NITROUS',
    artist: 'Don Toliver',
    detectedAt: '2026-12-05',
    extraFields: [
      {
        label: messages[locale].Notification.tracks,
        value: locale === 'en' ? '16 → 18 tracks' : '16 → 18 canciones',
      },
    ],
  });

  it('renders no body paragraph and puts the fields right under the title row', async () => {
    const { article } = await render('en', deluxeProps('en'));
    const [titleRow, fields] = Array.from(article.children);

    expect(article.querySelectorAll(':scope > p')).toHaveLength(2);
    expect(titleRow.tagName).toBe('P');
    expect(fields.tagName).toBe('DL');
    expect(article.children[2].tagName).toBe('P');
  });

  it('lists Artist, Tracks, Type in that order, and Spanish names them', async () => {
    const en = await render('en', deluxeProps('en'));
    const es = await render('es', deluxeProps('es'));

    expect(terms(en.article)).toEqual(['Artist', 'Tracks', 'Type']);
    expect(terms(es.article)).toEqual(['Artista', 'Canciones', 'Tipo']);
    expect(en.article.querySelectorAll('dd')[2].textContent).toBe(
      'Deluxe change',
    );
    expect(es.article.querySelectorAll('dd')[2].textContent).toBe(
      'Cambio en la edición deluxe',
    );
  });

  it('is static: no pulse marker, no image, no live region', async () => {
    const { host, article } = await render('en', deluxeProps('en'));

    expect(article.querySelector('[data-needle-last]')).toBeNull();
    expect(host.querySelector('img, picture, svg')).toBeNull();
    expect(host.querySelector('[role="status"], [aria-live]')).toBeNull();
  });

  it('marks the article only when it is a placeholder', async () => {
    const plain = await render('en', deluxeProps('en'));
    const flagged = await render('en', {
      ...deluxeProps('en'),
      placeholder: true,
    });
    const unflagged = await render('en', {
      ...deluxeProps('en'),
      placeholder: false,
    });

    expect(plain.article.hasAttribute('data-placeholder')).toBe(false);
    expect(unflagged.article.hasAttribute('data-placeholder')).toBe(false);
    expect(flagged.article.hasAttribute('data-placeholder')).toBe(true);
  });

  it('says in visible text that a placeholder is not a real alert', async () => {
    const plain = await render('en', deluxeProps('en'));
    const flaggedEn = await render('en', {
      ...deluxeProps('en'),
      placeholder: true,
    });
    const flaggedEs = await render('es', {
      ...deluxeProps('es'),
      placeholder: true,
    });

    expect(plain.article.textContent).not.toContain('Example alert');
    expect(flaggedEn.article.textContent).toContain(
      'Example alert, not a real one yet',
    );
    expect(flaggedEs.article.textContent).toContain(
      'Alerta de ejemplo, todavía no es una real',
    );
  });

  it('still renders a body paragraph when one is given', async () => {
    const { article } = await render('en', {
      ...deluxeProps('en'),
      body: 'A body line',
    });

    expect(article.querySelectorAll(':scope > p')).toHaveLength(3);
    expect(article.querySelectorAll('p')[1].textContent).toBe('A body line');
  });
});

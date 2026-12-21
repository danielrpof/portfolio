import { Analytics } from '@vercel/analytics/next';
import type { Metadata, Viewport } from 'next';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { chillax, satoshi } from '@/app/fonts';
import { EntranceEffects } from '@/components/EntranceEffects/EntranceEffects';
import { Footer } from '@/components/Footer/Footer';
import { TopBar } from '@/components/TopBar/TopBar';
import { routing } from '@/i18n/routing';
import { analyticsEnabled } from '@/lib/analytics';
import { MOTION_GATE } from '@/lib/motion-gate';
import { siteConfig } from '@/lib/site-config';
import { THEME_COLOR } from '@/lib/theme-color';
import '../globals.css';
import '../entrance.css';

// Every page is statically generated: any request-time API used under this
// layout (headers, cookies, ...) must fail the build rather than go dynamic.
export const dynamic = 'error';
export const dynamicParams = false;

// viewport-fit=cover makes env(safe-area-inset-bottom) non-zero on iOS.
export const viewport: Viewport = {
  viewportFit: 'cover',
  colorScheme: 'dark',
  themeColor: THEME_COLOR,
};

const openGraphLocales = {
  en: 'en_US',
  es: 'es_CO',
} satisfies Record<(typeof routing.locales)[number], string>;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: Pick<LayoutProps<'/[locale]'>, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const [t, hero] = await Promise.all([
    getTranslations({ locale, namespace: 'Metadata' }),
    getTranslations({ locale, namespace: 'Hero' }),
  ]);

  return {
    // Every relative URL in the metadata (canonical, alternates, the preview
    // image) resolves against this origin.
    metadataBase: new URL(siteConfig.siteUrl),
    title: t('title'),
    // Only the fields every page shares. A page-level openGraph object would
    // replace this one wholesale, so pages never set their own.
    openGraph: {
      type: 'website',
      siteName: hero('name'),
      locale: openGraphLocales[locale],
    },
    robots: siteConfig.launched ? undefined : { index: false, follow: false },
  };
}

export default async function RootLayout({
  children,
  nowbar,
  params,
}: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const messages = await getMessages();
  const t = await getTranslations({ locale, namespace: 'TopBar' });

  return (
    <html
      lang={locale}
      data-scroll-behavior="smooth"
      className={`${chillax.variable} ${satoshi.variable}`}
      // The inline gate sets data-motion on <html> before React hydrates.
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: MOTION_GATE }} />
      </head>
      <body>
        {/* First focusable element on every page: jumps past the top bar. */}
        <a href="#main" className="skipLink">
          {t('skipToContent')}
        </a>
        {/* Only the namespaces client components need, to keep the payload small. */}
        <NextIntlClientProvider
          messages={{ LocaleSwitch: messages.LocaleSwitch }}
        >
          <div className="shell">
            <TopBar locale={locale} />
            {children}
            <Footer />
          </div>
          {nowbar}
        </NextIntlClientProvider>
        <EntranceEffects />
        {analyticsEnabled(process.env) && <Analytics />}
      </body>
    </html>
  );
}

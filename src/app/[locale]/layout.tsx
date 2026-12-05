import type { Metadata, Viewport } from 'next';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Footer } from '@/components/Footer/Footer';
import { LocaleSwitch } from '@/components/LocaleSwitch/LocaleSwitch';
import { routing } from '@/i18n/routing';
import { siteConfig } from '@/lib/site-config';
import '../globals.css';

// Every page is statically generated: any request-time API used under this
// layout (headers, cookies, ...) must fail the build rather than go dynamic.
export const dynamic = 'error';
export const dynamicParams = false;

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: Pick<LayoutProps<'/[locale]'>, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'Metadata' });

  return {
    title: t('title'),
    robots: siteConfig.launched ? undefined : { index: false, follow: false },
  };
}

export default async function RootLayout({
  children,
  params,
}: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const messages = await getMessages();

  return (
    <html lang={locale}>
      <body>
        {/* Only the namespaces client components need, to keep the payload small. */}
        <NextIntlClientProvider
          messages={{ LocaleSwitch: messages.LocaleSwitch }}
        >
          <header>
            <LocaleSwitch />
          </header>
          {children}
          <Footer />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}

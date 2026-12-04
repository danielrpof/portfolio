import { hasLocale } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';
import { locale as getRootLocale } from 'next/root-params';
import { messages } from './messages';
import { routing } from './routing';

export default getRequestConfig(async () => {
  const value = await getRootLocale();
  const locale = hasLocale(routing.locales, value)
    ? value
    : routing.defaultLocale;

  return {
    locale,
    messages: messages[locale],
  };
});

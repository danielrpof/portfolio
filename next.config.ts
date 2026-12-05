import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { siteConfig } from './src/lib/site-config.ts';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Headers are checked before public/ files; the launch switch turns this off.
  async headers() {
    if (siteConfig.launched) return [];
    return [
      {
        source: '/cv/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
      },
    ];
  },
};

const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);

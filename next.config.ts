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
  // The projects index has no page of its own: it lands on the section that
  // lists the projects. Temporary, so a real index can replace it later.
  async redirects() {
    return [
      {
        source: '/:locale(en|es)/projects',
        destination: '/:locale#other-projects',
        permanent: false,
      },
    ];
  },
};

const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);

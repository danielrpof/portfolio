import type { MetadataRoute } from 'next';
import { absoluteUrl } from '@/lib/seo';

// Crawlers are allowed in even before launch: a crawler that is turned away
// never sees the pages' noindex, so blocking would hide it, not enforce it.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/' },
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}

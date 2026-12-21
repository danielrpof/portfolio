import type { MetadataRoute } from 'next';
import { absoluteUrl, sitemapAlternates } from '@/lib/seo';
import pages from '../../pages.json';

// One entry per page in the page list, in that order, each naming its
// counterparts. There is no last-modified date: it would change on every
// build without saying anything about the page.
export default function sitemap(): MetadataRoute.Sitemap {
  return pages.map((page) => ({
    url: absoluteUrl(page),
    alternates: { languages: sitemapAlternates(page) },
  }));
}

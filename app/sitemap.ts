import type { MetadataRoute } from 'next';
import { POPULAR_QUESTIONS, popularSlug } from '@/lib/popular';
import { SITE_URL } from '@/lib/site';

export default function sitemap(): MetadataRoute.Sitemap {
  const popularPages = POPULAR_QUESTIONS.map((question) => popularSlug(question))
    .filter((slug): slug is string => slug !== undefined)
    .map((slug) => ({ url: `${SITE_URL}/q/${slug}`, priority: 0.7 }));
  return [{ url: SITE_URL, priority: 1 }, { url: `${SITE_URL}/about`, priority: 0.5 }, ...popularPages];
}

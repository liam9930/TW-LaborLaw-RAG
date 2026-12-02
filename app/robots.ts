import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

/** 擋掉 /api/：避免爬蟲打到會花 LLM 額度的 API（PLAN.md §8 第 12 步） */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: '/api/' },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}

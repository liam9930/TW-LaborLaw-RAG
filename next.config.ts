import type { NextConfig } from 'next';
import { RETIRED_POPULAR_SLUGS } from './lib/popular-retired';

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  // 從熱門問題移除的題目（2026-12-08），舊的靜態頁網址轉到首頁，避免已分享的連結變 404。
  // 用暫時轉址（307）：之後如果放回熱門問題，瀏覽器與搜尋引擎不會一直記住轉址
  redirects() {
    return RETIRED_POPULAR_SLUGS.map((slug) => ({ source: `/q/${slug}`, destination: '/', permanent: false }));
  },
};

export default nextConfig;

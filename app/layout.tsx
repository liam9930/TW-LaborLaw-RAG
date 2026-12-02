import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import type { Metadata } from 'next';
import { Noto_Sans_TC } from 'next/font/google';
import { Footer } from './components/Footer';
import { SHARED_OPEN_GRAPH, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from '@/lib/site';
import { SiteHeader } from './components/SiteHeader';
import './globals.css';

// 中文字型很大，不預先載入；next/font 會依 unicode-range 拆檔，只下載頁面用到的字
const notoSansTC = Noto_Sans_TC({
  variable: '--font-noto-sans-tc',
  preload: false,
  display: 'swap',
});

// 分享預覽圖由 app/opengraph-image.png 與 app/about/opengraph-image.png 提供（檔案慣例，優先於這裡的設定）。
// canonical 與 openGraph.url 放在各頁：寫在 layout 會讓子頁面也指向首頁
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_TITLE, template: `%s｜${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  openGraph: SHARED_OPEN_GRAPH,
  twitter: { card: 'summary_large_image' },
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="zh-Hant-TW" className={`${notoSansTC.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <SiteHeader />
        {children}
        <Footer />
        {/* 只統計瀏覽次數與載入速度，不用 cookie；問題只存在頁面狀態、不在網址裡，所以不會被收集（PLAN §8 第 12 步） */}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}

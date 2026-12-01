import type { Metadata } from 'next';
import { Noto_Sans_TC } from 'next/font/google';
import { Footer } from './components/Footer';
import { SiteHeader } from './components/SiteHeader';
import './globals.css';

// 中文字型很大，不預先載入；next/font 會依 unicode-range 拆檔，只下載頁面用到的字
const notoSansTC = Noto_Sans_TC({
  variable: '--font-noto-sans-tc',
  preload: false,
  display: 'swap',
});

export const metadata: Metadata = {
  title: '台灣勞動法規問答',
  description: '用日常用語查詢勞基法、請假、性別平等工作、勞保、就保、勞退、職災保險等勞動法規，回答每一句都附上條號。',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="zh-Hant-TW" className={`${notoSansTC.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <SiteHeader />
        {children}
        <Footer />
      </body>
    </html>
  );
}

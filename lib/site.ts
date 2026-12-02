/**
 * 網站基本資料：metadata、sitemap、robots、JSON-LD 共用（PLAN.md §8 第 12 步）。
 * 正式網址寫死而不讀 VERCEL_URL：預覽部署的 canonical 也要指向正式網址。
 */
import { LAWS } from './laws';

export const SITE_URL = 'https://tw-labor-law-rag.vercel.app';
/** 公開的 GitHub repo（2026-12-02 改成公開） */
export const REPO_URL = 'https://github.com/liam9930/TW-LaborLaw-RAG';
export const SITE_NAME = '小鵲勞動法規問答';
/** 首頁標題（也是沒有自己標題的頁面的預設標題） */
export const SITE_TITLE = `${SITE_NAME}｜台灣勞動法規條文查詢`;
export const SITE_DESCRIPTION = `用日常用語查詢勞基法、請假、性別平等工作、勞保、就保、勞退、職災保險等 ${LAWS.length} 部台灣勞動法規，回答每一句都附上條號。`;

/**
 * 各頁 openGraph 共用的欄位。Next 的 metadata 是淺層合併，頁面一設定 openGraph 就會整個蓋掉 layout 的，
 * 所以 layout 與各頁都要展開這一份。
 */
export const SHARED_OPEN_GRAPH = { type: 'website', locale: 'zh_TW', siteName: SITE_NAME } as const;

/** 首頁的 JSON-LD（schema.org WebApplication）；`<` 換成 <，避免字串提早關掉 script 標籤 */
export function webApplicationJsonLd(): string {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: SITE_NAME,
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    inLanguage: 'zh-Hant-TW',
    applicationCategory: 'ReferenceApplication',
    operatingSystem: 'Any',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: 0, priceCurrency: 'TWD' },
  };
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

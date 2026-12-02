import type { Metadata } from 'next';
import Link from 'next/link';
import { LAWS } from '@/lib/laws';
import { SHARED_OPEN_GRAPH, SITE_NAME } from '@/lib/site';
import { DataVersionSection } from '../components/DataVersion';

export const metadata: Metadata = {
  title: '使用說明',
  description: '這個網站怎麼找條文、怎麼回答，以及使用上的限制。',
  alternates: { canonical: '/about' },
  openGraph: { ...SHARED_OPEN_GRAPH, url: '/about', title: `使用說明｜${SITE_NAME}`, description: '這個網站怎麼找條文、怎麼回答，以及使用上的限制。' },
};

/** 說明頁（Server Component）：除了「資料版本」區塊讀資料庫（快取一小時），其餘是靜態內容。 */
export default function AboutPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 pt-10 leading-7">
      <h1 className="text-2xl font-black">使用說明</h1>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">這個網站做什麼</h2>
        <p>用日常用語提問，系統會從勞動法規條文中找出相關條文，再根據這些條文回答。回答的每一句都會標出依據的條號，下方列出引用的條文卡片，可以點開法務部的原文。</p>
        <p>
          目前收錄：{LAWS.map((law) => `《${law.name}》`).join('、')}
          的現行條文本文、勞動部常見問答（勞動部對常見問題的說明，約七成放進資料庫，其餘用來評測），以及《勞動基準法》《勞動基準法施行細則》《勞工請假規則》《最低工資法》相關、沒有廢止的勞動部函釋（勞動法令查詢系統，每月更新）。
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">怎麼回答</h2>
        <ol className="list-decimal pl-6">
          <li>用問題的意思（向量）找出最相關的條文；問題裡提到條號（例如「第 38 條」）時，那一條一定排在最前面。</li>
          <li>只把找到的幾條條文交給 AI，要求只根據這些條文回答、每一句標條號，條文沒寫的就說「依現有條文查不到」。</li>
          <li>回答中的條號會再用程式檢查：不在這次找到的條文裡的，標示「無法驗證」，不會做成可點的標籤。</li>
          <li>也會找出最相關的勞動部常見問答，補充條文沒寫到的實務說明。回答會標成「勞動部問答 A」並另外列出問答卡片，連到勞動部原頁面；這是勞動部的說明，不是法律條文，兩者不一致時以條文為準。</li>
          <li>
            也會找出相關的勞動部函釋：優先找掛在這次找到的條文底下的函釋，再找意思最接近的。回答會標成「勞動部函釋
            A」並另外列出函釋卡片，附發文字號、日期與勞動法令查詢系統原文；函釋是勞動部的行政解釋，不是法律條文，發文後法條若有修正，以條文為準。
          </li>
          <li>只輸入條號（例如「勞基法第 42 條」）時，直接顯示條文原文，不經過 AI。</li>
        </ol>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">用截圖提問</h2>
        <ol className="list-decimal pl-6">
          <li>按輸入框左邊的圖片按鈕（「傳截圖」），上傳一張 PNG、JPG 或 WebP 圖片，例如和主管的對話、公司公告、班表；輸入框裡的文字會當作補充說明。</li>
          <li>AI 只負責把截圖整理成一段文字問題，不回答法律問題。整理好的文字會先給你確認，可以修改，按「用這段文字提問」才開始查條文、回答。</li>
          <li>截圖只用來整理問題：圖片在瀏覽器縮小後送出，伺服器不保存、不寫進紀錄。圖片仍會送到 Google Gemini 處理，上傳前請先遮住姓名、電話、薪資帳號等個人資料。</li>
        </ol>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">限制</h2>
        <ul className="list-disc pl-6">
          <li>只依法條本文、勞動部常見問答與部分勞動部函釋（只收上述 4 部法規相關、沒有廢止的），不含其他法規的函釋、法院判決與實務見解，也不是法律意見。</li>
          <li>AI 仍可能把條文意思講錯；請以卡片中的條文原文為準，重要事情請洽勞動部 1955 專線或各縣市勞工局。</li>
          <li>每年公告的金額（例如最低工資）不在條文裡，卡片會附上勞動部的說明頁面。</li>
          <li>多輪對話只參考最近 3 輪；每一輪都只根據這一輪找到的條文回答。</li>
          <li>網站用 Vercel Web Analytics 與 Speed Insights 統計瀏覽次數與載入速度，不使用 cookie，也不收集你輸入的問題內容。</li>
        </ul>
      </section>

      <DataVersionSection />

      <p>
        <Link href="/" className="underline underline-offset-2">
          回到首頁提問
        </Link>
      </p>
    </main>
  );
}

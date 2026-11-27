import Link from 'next/link';

/** 頁尾（Server Component）：固定顯示資料來源與免責聲明（CLAUDE.md RAG 硬規則）。 */
export function Footer() {
  return (
    <footer className="mt-10 border-t border-zinc-200 px-4 py-6 text-sm text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
      <div className="mx-auto flex max-w-3xl flex-col gap-1">
        <p>
          資料來源：
          <a href="https://data.openfun.tw/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            歐噴資料庫（data.openfun.tw）
          </a>
          ／
          <a href="https://law.moj.gov.tw/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            法務部全國法規資料庫
          </a>
        </p>
        <p>僅依法條本文，不含勞動部函釋，非法律意見。個案問題請洽勞動部 1955 專線或各縣市勞工局。</p>
        <p>
          <Link href="/" className="underline underline-offset-2">
            首頁
          </Link>
          ・
          <Link href="/about" className="underline underline-offset-2">
            使用說明
          </Link>
        </p>
      </div>
    </footer>
  );
}

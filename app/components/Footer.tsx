import Link from 'next/link';
import { LastCheckedNote } from './DataVersion';
import { MagpieMark } from './Magpie';

const SOURCES = [
  { href: 'https://data.openfun.tw/', label: '歐噴資料庫（data.openfun.tw）' },
  { href: 'https://law.moj.gov.tw/', label: '法務部全國法規資料庫' },
  { href: 'https://www.mol.gov.tw/1607/28690/2282/', label: '勞動部常見問答' },
  { href: 'https://laws.mol.gov.tw/', label: '勞動部勞動法令查詢系統（函釋）' },
  { href: 'https://www.mol.gov.tw/1607/28162/28166/28180/99861/28184/29016/', label: '勞動部歷年最低工資／基本工資調整' },
] as const;

/**
 * 頁尾（Server Component）：固定顯示資料來源（含勞動部最低工資公告）、勞動部問答與函釋的授權與免責聲明（CLAUDE.md RAG 硬規則）。
 * 左欄是聲明，右欄是資料來源；最下面一列是資料核對日期與頁面連結。
 */
export function Footer() {
  return (
    <footer className="mt-12 border-t border-line bg-surface text-sm text-muted">
      <div className="mx-auto grid max-w-3xl gap-8 px-4 py-8 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-3">
          <Link href="/" className="flex items-center gap-2 text-foreground no-underline">
            <MagpieMark size={28} detailed={false} />
            <span className="font-black tracking-wide">小鵲勞動法規問答</span>
          </Link>
          <p className="leading-6 font-medium text-foreground">依中華民國（臺灣）現行法條本文、勞動部常見問答、部分勞動部函釋與勞動部最低工資公告，非法律意見；不適用其他國家或地區。</p>
          <p className="leading-6">個案問題請洽勞動部 1955 專線或各縣市勞工局。</p>
        </div>
        <section aria-labelledby="footer-sources" className="flex flex-col gap-2">
          <h2 id="footer-sources" className="text-xs font-bold tracking-widest text-foreground">
            資料來源
          </h2>
          <ul className="flex flex-col gap-1.5 leading-6">
            {SOURCES.map((source) => (
              <li key={source.href}>
                <a href={source.href} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:text-primary-strong hover:underline">
                  {source.label}
                </a>
              </li>
            ))}
          </ul>
          <p className="text-xs leading-5">
            勞動部資料依
            <a href="https://www.mol.gov.tw/2578/2584/3276/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-primary-strong">
              政府資料開放授權條款第 1 版
            </a>
            使用
          </p>
        </section>
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 text-xs leading-5">
          <LastCheckedNote />
          <nav aria-label="頁尾連結" className="flex gap-4">
            <Link href="/" className="hover:text-primary-strong">
              首頁
            </Link>
            <Link href="/about" className="hover:text-primary-strong">
              使用說明
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}

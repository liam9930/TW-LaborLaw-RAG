import Link from 'next/link';
import { MagpieMark } from './Magpie';

/** 頁首（Server Component）：小鵲標誌、網站名稱與說明頁連結。 */
export function SiteHeader() {
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 text-foreground no-underline">
          <MagpieMark size={34} />
          <span className="text-lg font-black tracking-wide">小鵲勞動法規問答</span>
          <span className="rounded-md border border-line px-1.5 py-0.5 text-xs font-bold text-muted">台灣</span>
        </Link>
        <nav aria-label="主選單" className="flex flex-wrap text-[15px]">
          <Link href="/about" className="rounded-lg px-3 py-2.5 text-primary-strong hover:bg-background">
            使用說明
          </Link>
          <Link href="/about#data-version" className="rounded-lg px-3 py-2.5 text-primary-strong hover:bg-background">
            資料版本
          </Link>
        </nav>
      </div>
    </header>
  );
}

import Link from 'next/link';
import { MagpieMark } from './Magpie';
import { TourButton } from './TourButton';

/**
 * 頁首（Server Component）：小鵲標誌、網站名稱、導覽按鈕（TourButton，Client Component）與說明頁連結。
 * 手機寬度（小於 640px）收成一行：淡藍底接著首頁首屏，選單換成「導覽」「說明」兩個圖示按鈕。
 */
export function SiteHeader() {
  return (
    <header className="border-b border-transparent bg-primary-tint sm:border-line sm:bg-surface">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 py-1.5 pr-2 pl-4 sm:flex-wrap sm:px-4 sm:py-3">
        <Link href="/" className="flex min-w-0 items-center gap-2 text-foreground no-underline">
          <MagpieMark size={34} className="size-[30px] shrink-0 sm:size-[34px]" />
          <span className="text-[17px] font-black tracking-wide sm:text-lg">小鵲勞動法規問答</span>
          <span className="rounded-md border border-line px-1.5 py-0.5 text-xs font-bold text-muted">台灣</span>
        </Link>
        <nav aria-label="主選單" className="flex text-[15px]">
          <TourButton />
          <Link href="/about" aria-label="使用說明與資料版本" className="flex size-11 items-center justify-center rounded-xl text-primary-strong hover:bg-surface sm:hidden">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v5M12 7.5v.5" />
            </svg>
          </Link>
          <Link href="/about" className="hidden rounded-lg px-3 py-2.5 text-primary-strong hover:bg-background sm:block">
            使用說明
          </Link>
          <Link href="/about#data-version" className="hidden rounded-lg px-3 py-2.5 text-primary-strong hover:bg-background sm:block">
            資料版本
          </Link>
        </nav>
      </div>
    </header>
  );
}

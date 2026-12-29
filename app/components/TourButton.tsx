'use client';

import { useRouter } from 'next/navigation';
import { requestTour, TOUR_PARAM } from './tour-bus';

/** 頁首的「導覽」：在首頁直接開始，在其他頁先回首頁（帶 ?tour=1，對話區載入後開始）。手機寬度只有圖示 */
export function TourButton() {
  const router = useRouter();

  function start() {
    if (window.location.pathname === '/') requestTour();
    else router.push(`/?${TOUR_PARAM}=1`);
  }

  return (
    <>
      <button type="button" onClick={start} aria-label="導覽：怎麼提問、怎麼分享回答" className="flex size-11 items-center justify-center rounded-xl text-primary-strong hover:bg-surface sm:hidden">
        <TourIcon />
      </button>
      <button type="button" onClick={start} className="hidden rounded-lg px-3 py-2.5 text-primary-strong hover:bg-background sm:block">
        導覽
      </button>
    </>
  );
}

/** 指南針：導覽 */
function TourIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="m15.5 8.5-2 5-5 2 2-5z" />
    </svg>
  );
}

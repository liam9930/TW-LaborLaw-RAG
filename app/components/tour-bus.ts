/**
 * 導覽入口（頁首按鈕、首頁提示文字）通知對話區開始導覽。頁首在 layout 裡，和對話區不是父子關係，用事件溝通；
 * 不在首頁時改成帶 ?tour=1 回首頁，對話區載入時看到這個參數就開始導覽。
 */

export const TOUR_EVENT = 'magpie:tour';
/** 回首頁開始導覽的網址參數 */
export const TOUR_PARAM = 'tour';

export function requestTour() {
  window.dispatchEvent(new Event(TOUR_EVENT));
}

/**
 * 導覽「截圖變成問題」那一步的示範動畫（2026-12-29 使用者決定）：聊天 → 截圖 → 上傳 → 整理成問題，一直重播。
 * 最後浮出的確認窗照 ScreenshotUpload 的實際確認窗（說明、問題、取消／用這段文字提問、提醒），並示範按下「用這段文字提問」。
 * 純 CSS 動畫（app/globals.css 的 .shot-*），減少動態效果時改成一張靜態圖：縮小的聊天截圖上疊著確認窗。
 * 聊天畫面照 eval/screenshots 測試圖片的樣子（2026-12-30 使用者決定）：藍灰底、對方白色泡泡、自己綠色泡泡、
 * 泡泡上方標「老闆」「我」，來回五句（2026-12-30 使用者決定），一看就知道是通訊軟體的截圖；不放任何 App 的標誌或名稱。
 * 內容都是寫死的文字，沒有使用者輸入，所以直接用 innerHTML。
 */

const IMAGE_ICON =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/></svg>';

const DEMO_HTML = `
<div class="shot-stage" aria-hidden="true">
  <div class="shot-chat">
    <div class="shot-msg shot-msg-them"><span class="shot-name">老闆</span><p class="shot-bubble">下個月的特休，公司統一排在月底</p></div>
    <div class="shot-msg shot-msg-me"><span class="shot-name">我</span><p class="shot-bubble">可以自己排嗎？我想月初回老家</p></div>
    <div class="shot-msg shot-msg-them"><span class="shot-name">老闆</span><p class="shot-bubble">月底比較好排班，大家都一樣</p></div>
    <div class="shot-msg shot-msg-me"><span class="shot-name">我</span><p class="shot-bubble">公司可以直接決定日期嗎？</p></div>
    <div class="shot-msg shot-msg-them"><span class="shot-name">老闆</span><p class="shot-bubble">之前都是這樣排的</p></div>
  </div>
  <div class="shot-flash"></div>
  <div class="shot-result">
    <p class="shot-result-label">系統從截圖整理出下面的問題，請確認或修改後再提問：</p>
    <p class="shot-result-draft">公司可以統一指定特休日期嗎？</p>
    <div class="shot-result-actions"><span class="shot-result-cancel">取消</span><span class="shot-result-btn">用這段文字提問</span></div>
    <p class="shot-result-note">截圖只用來整理問題，不會保存。上傳前請先遮住姓名、電話等個人資料。</p>
  </div>
  <div class="shot-input">
    <span class="shot-upload">${IMAGE_ICON}</span>
    <span class="shot-placeholder">問小鵲…</span>
  </div>
</div>`;

/** 做出示範動畫的元素；螢幕閱讀器只讀 aria-label */
export function createScreenshotDemo(): HTMLElement {
  const figure = document.createElement('figure');
  figure.className = 'shot-demo';
  figure.setAttribute('role', 'img');
  figure.setAttribute('aria-label', '示範：截下和老闆的聊天畫面，按圖片按鈕上傳，小鵲整理成「公司可以統一指定特休日期嗎？」');
  figure.innerHTML = DEMO_HTML;
  return figure;
}

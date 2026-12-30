/**
 * 導覽的引導手指（2026-12-29 使用者決定）：點擊步驟時，一隻手指停在要點的地方、一直做點擊的動作（指尖有水波）。
 * 掛在 body 上、position: fixed，每個畫面跟著目標元素的位置移動（捲動、版面變動都跟得上）；不攔點擊（pointer-events: none）。
 * 樣式在 app/globals.css 的 .tour-finger（DESIGN_SYSTEM 8.17），減少動態效果時手指不動、沒有水波。
 */

/**
 * 手的形狀：食指、手掌、拇指。先畫一層有外框的，再畫一層只有填色的蓋上去，只留下整隻手的外輪廓。
 * viewBox 32×40，指尖在 (14, 2)。
 */
const HAND_SHAPES = '<rect x="10" y="2" width="8" height="22" rx="4"/><rect x="6" y="16" width="22" height="20" rx="7"/><ellipse cx="7" cy="25" rx="3.5" ry="6" transform="rotate(-25 7 25)"/>';
const HAND_SVG = `<svg class="tour-finger-hand" width="44" height="55" viewBox="0 0 32 40"><g class="tour-finger-outline">${HAND_SHAPES}</g><g class="tour-finger-fill">${HAND_SHAPES}</g><path class="tour-finger-crease" d="M18 22v4M23 22v4"/></svg>`;

/** 寬的元素（輸入框）點左邊一點，不點正中間 */
const MAX_OFFSET_X = 56;
/** 指尖下方要留這麼多空間給手；不夠時（例如手機貼底的輸入列）手改從右邊伸過來、橫著指 */
const HAND_LENGTH = 64;

let finger: HTMLElement | null = null;
let target: Element | null = null;
let frame = 0;

function follow() {
  if (!finger || !target) return;
  const rect = target.getBoundingClientRect();
  const x = rect.left + Math.min(rect.width / 2, MAX_OFFSET_X);
  const y = rect.top + rect.height / 2;
  // 以指尖為圓心逆時針轉 90 度：指尖朝左，手在右邊
  const sideways = window.innerHeight - y < HAND_LENGTH ? ' rotate(-90deg)' : '';
  finger.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)${sideways}`;
  frame = requestAnimationFrame(follow);
}

/** 手指移到這個元素上，開始點擊動作 */
export function showFinger(element: Element) {
  if (!finger) {
    finger = document.createElement('div');
    finger.className = 'tour-finger';
    finger.setAttribute('aria-hidden', 'true');
    finger.innerHTML = `<span class="tour-finger-ripple"></span>${HAND_SVG}`;
    document.body.append(finger);
  }
  target = element;
  cancelAnimationFrame(frame);
  follow();
}

/** 收起手指 */
export function hideFinger() {
  cancelAnimationFrame(frame);
  target = null;
  finger?.remove();
  finger = null;
}

/**
 * 首頁小鵲（HeroMagpie）與輸入框（Chat）之間的溝通（PLAN.md §8 第 11 步分鏡 2）。
 * 兩個 Client Component 在頁面上不是父子關係，用這個模組共用狀態：
 * - 首頁小鵲在畫面上時，輸入框上先不放鳥（同一時間只有一隻小鵲）
 * - 輸入框打字時，首頁小鵲轉頭看輸入框
 * - 送出第一題時，首頁小鵲飛到輸入框，落地後交給輸入框上的平面小鵲
 */

/** 小鵲在輸入框上落腳的位置（畫面座標，像素）：x 是鳥的中心、y 是腳踩的高度、width 是平面小鵲的寬度 */
export interface PerchTarget {
  x: number;
  y: number;
  width: number;
}

/** 首頁小鵲收到召喚後飛下來，落地時呼叫 onLanded */
export type SummonHandler = (target: PerchTarget, onLanded: () => void) => void;

let summonHandler: SummonHandler | null = null;
const presenceListeners = new Set<() => void>();
const typingListeners = new Set<(typing: boolean) => void>();

function notifyPresence() {
  for (const listener of presenceListeners) listener();
}

/** 首頁小鵲出現在畫面上時登記；回傳取消登記的函式 */
export function registerHero(handler: SummonHandler): () => void {
  summonHandler = handler;
  notifyPresence();
  return () => {
    if (summonHandler !== handler) return;
    summonHandler = null;
    notifyPresence();
  };
}

/** 首頁小鵲是否在畫面上（給 useSyncExternalStore） */
export function getHeroPresent(): boolean {
  return summonHandler !== null;
}

export function subscribeHeroPresence(listener: () => void): () => void {
  presenceListeners.add(listener);
  return () => presenceListeners.delete(listener);
}

/**
 * 送出第一題：請首頁小鵲飛到輸入框。首頁小鵲不在時回傳 false，由呼叫端直接讓輸入框上的小鵲出發。
 * 只會成功一次：飛走之後首頁小鵲就取消登記。
 */
export function summonHero(target: PerchTarget, onLanded: () => void): boolean {
  const handler = summonHandler;
  if (!handler) return false;
  handler(target, onLanded);
  return true;
}

/** 輸入框是否有文字 */
export function setTyping(typing: boolean): void {
  for (const listener of typingListeners) listener(typing);
}

export function onTyping(listener: (typing: boolean) => void): () => void {
  typingListeners.add(listener);
  return () => typingListeners.delete(listener);
}

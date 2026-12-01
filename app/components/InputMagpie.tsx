'use client';

import { Feather, Magpie } from './Magpie';

/**
 * 輸入框上的小鵲（PLAN.md §8 第 11 步分鏡 1）的階段：
 * idle 待機（輸入框有字時低頭看文字）→ departing 送出時飛走 → away 找條文中（只剩一根羽毛）
 * → returning 回答完成時飛回來 → delivered 叼著卡片 / notFound 低頭 → 使用者再打字或幾秒後回到 idle。
 */
export type PerchPhase = 'idle' | 'departing' | 'away' | 'returning' | 'delivered' | 'notFound';

/** 飛走與飛回的動畫長度（毫秒），和 globals.css 的 .perch-depart、.perch-return 一致 */
export const PERCH_DEPART_MS = 500;
export const PERCH_RETURN_MS = 600;

/**
 * 停在送出按鈕上方的小鵲。放在輸入框外框（position: relative）裡，所以永遠在畫面內、不會蓋住輸入框；
 * 不接收點擊。輸入框的上緣就是樹枝，所以不畫樹枝。
 */
export function PerchedMagpie({ phase, typing, carrying }: { phase: PerchPhase; typing: boolean; carrying: boolean }) {
  let bird;
  if (phase === 'departing') bird = <Magpie pose="flying" branch={false} className="perch-depart w-full" />;
  else if (phase === 'away') bird = <Feather className="perch-feather absolute right-1 bottom-[9px] w-7" />;
  else if (phase === 'returning') bird = <Magpie pose="flying" branch={false} carrying={carrying} className="perch-return w-full" />;
  else if (phase === 'delivered') bird = <Magpie pose="delivering" branch={false} className="w-full" />;
  else if (phase === 'notFound') bird = <Magpie pose="notFound" branch={false} className="w-full" />;
  else if (typing) bird = <Magpie pose="typing" branch={false} className="w-full -scale-x-100" />;
  else bird = <Magpie pose="idle" animated wings={false} branch={false} className="w-full" />;

  return (
    <div aria-hidden="true" className="pointer-events-none absolute right-3 bottom-[calc(100%-9px)] z-10 aspect-[260/240] w-13 sm:w-16">
      {bird}
    </div>
  );
}

/** 小鵲送回卡片後的提示：點一下捲到這則回答的卡片。卡片已經在畫面內時不顯示（由 Chat 判斷）。 */
export function SourcesToast({ count, onlyArticles, onClick }: { count: number; onlyArticles: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="sources-toast absolute bottom-[calc(100%+10px)] left-1 z-10 flex min-h-10 items-center gap-1 rounded-full border border-line bg-surface px-4 text-sm font-bold text-primary-strong shadow-md hover:border-primary"
    >
      送來 {count} 張{onlyArticles ? '條文卡' : '卡片'}
      <span aria-hidden="true">↓</span>
    </button>
  );
}

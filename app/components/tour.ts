import { driver, type Config, type Driver, type DriveStep } from 'driver.js';
import 'driver.js/dist/driver.css';
import { TOUR_ANSWER_STEPS, TOUR_FULL_STEP_COUNT, TOUR_INPUT_STEP_COUNT, TOUR_INPUT_STEPS, tourProgress, type TourCopy } from '@/lib/tour';

/**
 * 首頁導覽（driver.js）。分兩段：先介紹輸入框與截圖按鈕，再介紹回答與「複製回答」。
 * 還沒有回答時第二段要等示範題回答完成，所以兩段是兩個 driver，中間由 Chat 送出示範題。
 * 指向的元素用 data-tour 屬性標記；回答與複製按鈕取最後一則。
 */

/** 輸入段最後一步之後怎麼接：送出示範題、介紹已經有的回答，或直接結束（有對話但沒有可介紹的回答） */
export type TourContinuation = 'demo' | 'existing' | 'none';

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function baseConfig(): Config {
  const reduced = prefersReducedMotion();
  return {
    animate: !reduced,
    smoothScroll: !reduced,
    showProgress: true,
    // 導覽期間不能按到被框起來的元素（例如真的打開選檔視窗）
    disableActiveInteraction: true,
    stagePadding: 6,
    stageRadius: 16,
    popoverClass: 'tour-popover',
    nextBtnText: '下一步',
    prevBtnText: '上一步',
    doneBtnText: '完成',
    closeBtnLabel: '關閉導覽',
  };
}

function popover(copy: TourCopy, current: number, total: number, extra: DriveStep['popover'] = {}): DriveStep['popover'] {
  return { title: copy.title, description: copy.description, progressText: tourProgress(current, total), side: 'top', align: 'start', ...extra };
}

/** 最後一則回答裡標了 data-tour 的元素 */
function lastTourElement(name: 'answer' | 'copy'): Element | undefined {
  const all = document.querySelectorAll(`[data-tour="${name}"]`);
  return all[all.length - 1];
}

/** 最後一則回答可以介紹（本文與複製按鈕都在畫面上） */
export function hasAnswerToShow(): boolean {
  return lastTourElement('answer') !== undefined && lastTourElement('copy') !== undefined;
}

/** 第一段：輸入框與截圖按鈕。最後一步按下一步時呼叫 onContinue（none 時就是「完成」） */
export function startInputTour(continuation: TourContinuation, onContinue: () => void): Driver {
  const total = continuation === 'none' ? TOUR_INPUT_STEP_COUNT : TOUR_FULL_STEP_COUNT;
  const last = continuation === 'none' ? {} : { nextBtnText: continuation === 'demo' ? '示範一次' : '下一步' };
  const tour = driver({
    ...baseConfig(),
    steps: [
      { element: '#question', popover: popover(TOUR_INPUT_STEPS.ask, 1, total) },
      { element: '#question', popover: popover(TOUR_INPUT_STEPS.articleNo, 2, total) },
      { element: '[data-tour="screenshot"]', popover: popover(TOUR_INPUT_STEPS.screenshot, 3, total) },
      {
        element: '[data-tour="screenshot"]',
        popover: popover(TOUR_INPUT_STEPS.privacy, 4, total, {
          ...last,
          onNextClick: () => {
            tour.destroy();
            if (continuation !== 'none') onContinue();
          },
        }),
      },
    ],
  });
  tour.drive();
  return tour;
}

/** 位置連續這麼多個畫面沒變，才算版面穩定 */
const STABLE_FRAMES = 6;
/** 最多等這麼久，動畫沒停也照樣開始 */
const STABLE_TIMEOUT_MS = 2000;

/** 等元素位置停下來：剛送出第一題時首屏收起、回答泡泡進場、卡片落下都會推動版面，driver.js 不會跟著重算框線 */
function waitForStableLayout(element: Element): Promise<void> {
  return new Promise((resolve) => {
    const started = performance.now();
    let last = '';
    let still = 0;
    const check = () => {
      const rect = element.getBoundingClientRect();
      const key = `${Math.round(rect.top + window.scrollY)},${Math.round(rect.height)}`;
      still = key === last ? still + 1 : 0;
      last = key;
      if (still >= STABLE_FRAMES || performance.now() - started > STABLE_TIMEOUT_MS) resolve();
      else requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  });
}

/**
 * 第二段：最後一則回答與它的「複製回答」。找不到元素或被取消時不開始，回傳 null。
 * 等版面停下來才開始；isCancelled 讓呼叫的人在等待期間取消（例如又開始了新的導覽、元件卸載）。
 */
export async function startAnswerTour(continuation: Exclude<TourContinuation, 'none'>, isCancelled: () => boolean): Promise<Driver | null> {
  const answer = lastTourElement('answer');
  const copy = lastTourElement('copy');
  if (!answer || !copy) return null;
  await waitForStableLayout(answer);
  if (isCancelled()) return null;
  const total = TOUR_FULL_STEP_COUNT;
  const tour = driver({
    ...baseConfig(),
    // 框好之後若版面還在動（例如下方卡片落下時捲動），晚一點再重算一次框線
    onHighlighted: () => window.setTimeout(() => tour.isActive() && tour.refresh(), 500),
    steps: [
      // 回到第一段要重新送題目，所以這一步不放「上一步」
      { element: answer, popover: popover(TOUR_ANSWER_STEPS[continuation], total - 1, total, { side: 'bottom', showButtons: ['next', 'close'] }) },
      { element: copy, popover: popover(TOUR_ANSWER_STEPS.share, total, total, { side: 'bottom' }) },
    ],
  });
  tour.drive();
  return tour;
}

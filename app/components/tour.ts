import { driver, type Config, type Driver, type DriveStep, type PopoverDOM } from 'driver.js';
import 'driver.js/dist/driver.css';
import { TOUR_STEPS, tourPosition, tourProgress, type TourFlow } from '@/lib/tour';
import { createScreenshotDemo } from './screenshot-demo';
import { hideFinger, showFinger } from './tour-finger';

/**
 * 首頁導覽（driver.js 動作步驟）：要點的步驟有手指示範（tour-finger.ts），使用者真的點了才往下，「下一步」會先停用。
 * 還沒有對話時分兩段：先點輸入框（逐字打出示範題）、按送出；回答完成、版面停下來後，再看回答、點複製、點傳截圖、看截圖示範。
 * 兩段是兩個 driver，中間由 Chat 等示範題回答。指向的元素用 data-tour 屬性標記；回答與複製按鈕取最後一則。
 */

export interface TourHooks {
  /** 在輸入框逐字打出示範題，打完才 resolve */
  typeDemo: () => Promise<void>;
  /** 使用者按了送出：Chat 等示範題回答完成，再開始第二段 */
  onDemoSent: () => void;
}

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function baseConfig(): Config {
  const reduced = prefersReducedMotion();
  return {
    animate: !reduced,
    smoothScroll: !reduced,
    showProgress: true,
    stagePadding: 6,
    stageRadius: 16,
    popoverClass: 'tour-popover',
    nextBtnText: '下一步',
    prevBtnText: '上一步',
    doneBtnText: '完成',
    closeBtnLabel: '關閉導覽',
    // 各步共用同一個導覽框：其他步驟先拿掉截圖那一步插進去的示範動畫（截圖那一步有自己的 onPopoverRender，會取代這個）
    onPopoverRender: removeScreenshotDemo,
    // 點擊步驟（有 instruction）才出現手指
    onHighlighted: (element, current) => {
      if (element && current.popover?.instruction) showFinger(element);
      else hideFinger();
    },
    onDestroyed: hideFinger,
  };
}

function removeScreenshotDemo(popover: PopoverDOM) {
  popover.wrapper.querySelector('.shot-demo')?.remove();
}

/** 截圖示範那一步：在標題和說明之間放截圖示範動畫 */
function addScreenshotDemo(popover: PopoverDOM) {
  removeScreenshotDemo(popover);
  popover.description.before(createScreenshotDemo());
}

type StepName = keyof typeof TOUR_STEPS;

/**
 * 一步的設定。點擊步驟：框住的元素可以點（其他地方不行）、點了才往下；導覽框放在上方，
 * 因為手指從指尖往下長，放下方會被手蓋住。看的步驟：框住的元素不能點，按「下一步」往下。
 */
function step(flow: TourFlow, name: StepName, element: string | Element, extra: Partial<DriveStep> = {}, popoverExtra: DriveStep['popover'] = {}): DriveStep {
  const copy: { title: string; description: string; instruction?: string } = TOUR_STEPS[name];
  const { current, total } = tourPosition(flow, name);
  const action = copy.instruction !== undefined;
  return {
    element,
    disableActiveInteraction: !action,
    ...(action ? { advanceOn: { event: 'click', strict: true } } : {}),
    popover: {
      title: copy.title,
      description: copy.description,
      instruction: copy.instruction,
      progressText: tourProgress(current, total),
      side: action ? 'top' : 'bottom',
      align: 'start',
      ...popoverExtra,
    },
    ...extra,
  };
}

/**
 * 每個流程的最後兩步：點「傳截圖」→ 看截圖示範。使用者手邊不一定有截圖，所以導覽中點「傳截圖」
 * 不打開選檔視窗（createTour 攔下），直接到示範那一步；示範那一步按「完成」結束。
 */
function screenshotSteps(flow: TourFlow): DriveStep[] {
  return [
    step(flow, 'screenshot', '[data-tour="screenshot"]'),
    // 按鈕在畫面下方，導覽框放上方
    step(flow, 'screenshotDemo', '[data-tour="screenshot"]', {}, { side: 'top', popoverClass: 'tour-popover tour-popover-wide', onPopoverRender: addScreenshotDemo }),
  ];
}

/**
 * 建立 driver，導覽進行中攔下選檔視窗：ScreenshotUpload 按鈕的 onClick 會呼叫 file input 的 click()，
 * 對那個 click 事件 preventDefault 就不會打開視窗。driver.js 的 advanceOn 照樣收到按鈕的點擊、往下一步。
 */
function createTour(config: Config): Driver {
  const blockFilePicker = (event: MouseEvent) => {
    if (event.target instanceof HTMLInputElement && event.target.type === 'file') event.preventDefault();
  };
  window.addEventListener('click', blockFilePicker, true);
  return driver({
    ...config,
    onDestroyed: (element, current, opts) => {
      window.removeEventListener('click', blockFilePicker, true);
      config.onDestroyed?.(element, current, opts);
    },
  });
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

/**
 * 第一段。demo：點輸入框 → 逐字打出示範題 → 按送出（送出後結束這一段，交給 onDemoSent）；
 * none：點輸入框 → 點傳截圖 → 看截圖示範（有對話時不打示範題、不送出）。
 */
export function startInputTour(flow: Exclude<TourFlow, 'existing'>, hooks: TourHooks): Driver {
  const tour = createTour(baseConfig());
  // 點擊步驟完成時跑的是 onNextClick（和按「下一步」一樣）
  const ask = step(
    flow,
    'ask',
    '#question',
    {},
    {
      onNextClick: () => {
        if (flow !== 'demo') {
          tour.moveNext();
          return;
        }
        // 打字時收起手指，打完再移到送出
        hideFinger();
        void hooks.typeDemo().then(() => {
          if (tour.isActive()) tour.moveNext();
        });
      },
    },
  );
  const steps: DriveStep[] =
    flow === 'demo'
      ? [
          ask,
          step(
            flow,
            'send',
            '[data-tour="send"]',
            {},
            {
              // 這一段的最後一步，但整個導覽還沒完
              doneBtnText: '下一步',
              // 這次點擊已經由表單送出問題，第一段到這裡結束
              onNextClick: () => {
                tour.destroy();
                hooks.onDemoSent();
              },
            },
          ),
        ]
      : [ask, ...screenshotSteps(flow)];
  tour.setSteps(steps);
  tour.drive();
  return tour;
}

/** 位置連續這麼多個畫面沒變，才算版面穩定 */
const STABLE_FRAMES = 6;
/** 最多等這麼久，動畫沒停也照樣開始 */
const STABLE_TIMEOUT_MS = 2000;
/** 點了「複製回答」後，打勾停這麼久再往下 */
const COPIED_PAUSE_MS = 1000;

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
 * 第二段：看最後一則回答 → 點「複製回答」→ 點「傳截圖」→ 看截圖示範。找不到元素或被取消時不開始，回傳 null。
 * 等版面停下來才開始；isCancelled 讓呼叫的人在等待期間取消（例如又開始了新的導覽、元件卸載）。
 */
export async function startAnswerTour(flow: Exclude<TourFlow, 'none'>, isCancelled: () => boolean): Promise<Driver | null> {
  const answer = lastTourElement('answer');
  const copy = lastTourElement('copy');
  if (!answer || !copy) return null;
  await waitForStableLayout(answer);
  if (isCancelled()) return null;
  const base = baseConfig();
  const tour = createTour({
    ...base,
    onHighlighted: (element, current, opts) => {
      base.onHighlighted?.(element, current, opts);
      // 框好之後若版面還在動（例如下方卡片落下時捲動），晚一點再重算一次框線
      window.setTimeout(() => tour.isActive() && tour.refresh(), 500);
    },
    steps: [
      // 回到第一段要重新送題目，所以這一步不放「上一步」
      step(flow, 'answer', answer, {}, { showButtons: ['next', 'close'] }),
      step(flow, 'share', copy, { advanceDelay: COPIED_PAUSE_MS }),
      ...screenshotSteps(flow),
    ],
  });
  tour.drive();
  return tour;
}

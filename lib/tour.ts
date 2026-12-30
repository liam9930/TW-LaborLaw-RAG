import { POPULAR_QUESTIONS } from '@/lib/popular';

/**
 * 首頁導覽（2026-12-29）的文案與示範題。只教三件事：一般輸入、截圖輸入、複製回答分享給別人。
 * 點擊引導：要點的步驟有手指示範，使用者真的點了才往下（指向哪個元素、怎麼串接 driver.js 在 app/components/tour.ts）。
 */

/**
 * 示範題：必須是熱門問題。對話的第一題是熱門問題時直接用預先產生的回答、不呼叫 LLM（PLAN.md §5.4），
 * 所以只有還沒有對話時才打出並送出示範題（tests/tour.test.ts 會檢查）。
 */
export const TOUR_DEMO_QUESTION = '特休有幾天？';

export interface TourCopy {
  title: string;
  description: string;
  /** 要使用者做的動作；有這一行的步驟是點擊步驟，點了才往下 */
  instruction?: string;
}

export const TOUR_STEPS = {
  ask: {
    title: '用日常用語提問',
    description: '在這裡打問題，像跟朋友說話一樣就好；也可以直接輸入條號，例如「勞基法第 38 條」。',
    instruction: '點一下輸入框',
  },
  send: { title: '送出問題', description: '幫你打好一題了。送出後，小鵲會從勞動法規找出相關條文來回答。', instruction: '按「送出」' },
  answer: { title: '看回答', description: '回答的每一句都標出條號，下方卡片是引用的條文原文。' },
  share: { title: '分享給別人', description: '複製時會連同依據的條文一起複製，可以直接貼到 LINE 或 Email。', instruction: '點「複製回答」' },
  // 導覽中點「傳截圖」不打開選檔視窗（使用者手邊不一定有截圖），直接到下一步看示範（2026-12-30 使用者決定）
  screenshot: { title: '用截圖提問', description: '和主管的對話、公司公告、班表，都可以截圖上傳。', instruction: '點「傳截圖」' },
  screenshotDemo: {
    title: '截圖變成問題',
    description: '小鵲會先把截圖整理成文字問題，你確認後再送出。之後有截圖，按「傳截圖」選圖就可以；上傳前請先遮住姓名、電話等個人資料。',
  },
} as const satisfies Record<string, TourCopy>;

/**
 * 導覽怎麼走：
 * - demo：還沒有對話。點輸入框 → 打出示範題 → 送出 → 看回答 → 複製 → 點傳截圖 → 看截圖示範
 * - existing：已經有回答。不送題目（不是第一題就會呼叫 LLM），從看回答開始
 * - none：有對話但沒有可介紹的回答。只介紹輸入框與截圖
 */
export type TourFlow = 'demo' | 'existing' | 'none';

export const TOUR_FLOW_STEPS: Readonly<Record<TourFlow, readonly (keyof typeof TOUR_STEPS)[]>> = {
  demo: ['ask', 'send', 'answer', 'share', 'screenshot', 'screenshotDemo'],
  existing: ['answer', 'share', 'screenshot', 'screenshotDemo'],
  none: ['ask', 'screenshot', 'screenshotDemo'],
};

/** 這一步在這個流程裡是第幾步（從 1 開始）、共幾步 */
export function tourPosition(flow: TourFlow, step: keyof typeof TOUR_STEPS): { current: number; total: number } {
  const steps = TOUR_FLOW_STEPS[flow];
  return { current: steps.indexOf(step) + 1, total: steps.length };
}

/** 進度文字，例如「3 / 6」 */
export function tourProgress(current: number, total: number): string {
  return `${current} / ${total}`;
}

/** 示範題是熱門問題（不花額度） */
export function isDemoQuestionFree(): boolean {
  return POPULAR_QUESTIONS.includes(TOUR_DEMO_QUESTION);
}

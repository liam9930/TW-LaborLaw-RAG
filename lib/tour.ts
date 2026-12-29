import { POPULAR_QUESTIONS } from '@/lib/popular';

/**
 * 首頁導覽（2026-12-29）的文案與示範題。只教三件事：一般輸入、截圖輸入、複製回答分享給別人。
 * 指向哪個元素、怎麼串接 driver.js 在 app/components/tour.ts。
 */

/**
 * 示範題：必須是熱門問題。對話的第一題是熱門問題時直接用預先產生的回答、不呼叫 LLM（PLAN.md §5.4），
 * 所以只有還沒有對話時才送出示範題（tests/tour.test.ts 會檢查）。
 */
export const TOUR_DEMO_QUESTION = '特休有幾天？';

export interface TourCopy {
  title: string;
  description: string;
}

/** 介紹輸入方式的步驟：輸入框兩步、截圖按鈕兩步 */
export const TOUR_INPUT_STEPS = {
  ask: { title: '用日常用語提問', description: '像跟朋友說話一樣問就好，例如「老闆可以不准我請特休嗎？」。小鵲會找出相關條文來回答，每一句都標出條號。' },
  articleNo: { title: '也可以直接查條號', description: '輸入「勞基法第 38 條」，會直接顯示條文原文。' },
  screenshot: { title: '用截圖提問', description: '上傳和主管的對話、公司公告或班表的截圖，小鵲會先整理成一段文字問題，你確認或修改後再送出。輸入框裡的文字會當作補充說明。' },
  privacy: { title: '上傳前先遮個資', description: '截圖不會保存，但會送到 Google Gemini 處理。上傳前請先遮住姓名、電話、帳號等個人資料。' },
} as const satisfies Record<string, TourCopy>;

/** 介紹回答與分享的步驟；demo 是送出示範題時的說法，existing 是介紹已經有的最後一則回答 */
export const TOUR_ANSWER_STEPS = {
  demo: { title: '看回答', description: `我們用「${TOUR_DEMO_QUESTION}」示範：回答的每一句都標出條號，下方卡片是引用的條文原文。` },
  existing: { title: '看回答', description: '回答的每一句都標出條號，下方卡片是引用的條文原文。' },
  share: { title: '分享給別人', description: '按「複製回答」會把問題、回答和依據的條文一起複製，可以直接貼到 LINE 或 Email。' },
} as const satisfies Record<string, TourCopy>;

/** 輸入方式的步驟數 */
export const TOUR_INPUT_STEP_COUNT = Object.keys(TOUR_INPUT_STEPS).length;
/** 有回答可以介紹時的總步數 */
export const TOUR_FULL_STEP_COUNT = TOUR_INPUT_STEP_COUNT + 2;

/** 進度文字，例如「5 / 6」 */
export function tourProgress(current: number, total: number): string {
  return `${current} / ${total}`;
}

/** 示範題是熱門問題（不花額度） */
export function isDemoQuestionFree(): boolean {
  return POPULAR_QUESTIONS.includes(TOUR_DEMO_QUESTION);
}

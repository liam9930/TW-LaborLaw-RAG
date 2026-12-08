import type { RetrievedArticle, RetrievedFaq, RetrievedInterp, WageNotice } from '@/lib/chat-types';
import { sameWageNotices } from '@/lib/minimum-wage';

/**
 * 熱門問題（PLAN.md §5.4）：回答由 scripts/generate-popular-answers.ts 預先產生，存在 data/popular-answers.json，
 * 使用者點選時直接回覆，不呼叫 LLM。改動清單後要重新產生（pnpm popular）。
 * 2026-12-08 使用者決定：勞工、老闆、人資角度都要有，再加一題最低工資（PLAN.md §8 第 14 步）；
 * 換掉「加班費怎麼算？」「公司要資遣我，要提前多久通知？」「被資遣可以拿多少資遣費？」，舊網址在 next.config.ts 轉到首頁。
 */
export const POPULAR_QUESTIONS: readonly string[] = [
  '老闆要我加班可以拒絕嗎？',
  '特休有幾天？',
  '請病假會被扣全勤獎金嗎？',
  '現在最低工資是多少？',
  '員工要離職，要提前多久跟公司說？',
  '員工請特休，公司可以不准嗎？',
];

/**
 * 熱門問題靜態頁的網址代稱（PLAN.md §8 第 13 步）：/q/<slug>。用英文，改題目措辭時網址不變。
 * 每一題都要有代稱，新增題目時一起加（tests/popular.test.ts 會檢查）。
 */
export const POPULAR_SLUGS: Readonly<Record<string, string>> = {
  '老闆要我加班可以拒絕嗎？': 'refuse-overtime',
  '特休有幾天？': 'annual-leave',
  '請病假會被扣全勤獎金嗎？': 'sick-leave-attendance-bonus',
  '現在最低工資是多少？': 'minimum-wage',
  '員工要離職，要提前多久跟公司說？': 'resignation-notice',
  '員工請特休，公司可以不准嗎？': 'deny-annual-leave',
};

/**
 * 個別題目固定使用的模型（使用者審閱後決定）。pnpm popular 沒有指定 --model 時照這裡；沒列的用線上模型。
 * 2026-11-27：「老闆要我加班可以拒絕嗎？」用 Flash-Lite 只答第 42 條，改用 3.8 Flash（補上第 5、32 條）。
 * 2026-11-30：「請病假會被扣全勤獎金嗎？」Flash-Lite 把第 9 條第 2 項講錯，改用 3.8 Flash。
 * 2026-12-01 起線上模型也是 3.8 Flash，這兩題和線上相同；保留紀錄，之後換線上模型時再檢查。
 */
export const POPULAR_MODEL_OVERRIDES: Readonly<Record<string, string>> = {
  '老闆要我加班可以拒絕嗎？': 'gemini-3.8-flash',
  '請病假會被扣全勤獎金嗎？': 'gemini-3.8-flash',
};

export interface PopularAnswer {
  question: string;
  answer: string;
  /** 產生回答時檢索到的條文（引用卡片與引用檢查用） */
  articles: RetrievedArticle[];
  /** 產生回答時送進 prompt 的勞動部問答（問答卡片與代號檢查用；第 9 步之前產生的回答沒有） */
  faqs: RetrievedFaq[];
  /** 產生回答時送進 prompt 的勞動部函釋（第 10 步之前產生的回答沒有） */
  interps: RetrievedInterp[];
  /** 產生回答時送進 prompt 的勞動部最低工資公告（第 14 步之前產生的回答沒有）；和現在的公告不同時，對話區改成即時回答 */
  wages: WageNotice[];
  model: string | null;
  generatedAt: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const isArticle = (value: unknown): value is RetrievedArticle =>
  isRecord(value) &&
  typeof value.lawName === 'string' &&
  typeof value.lawCode === 'string' &&
  typeof value.articleNo === 'string' &&
  (value.chapter === null || typeof value.chapter === 'string') &&
  typeof value.content === 'string' &&
  typeof value.sourceUrl === 'string' &&
  (value.similarity === null || typeof value.similarity === 'number');

const isFaq = (value: unknown): value is RetrievedFaq =>
  isRecord(value) &&
  typeof value.label === 'string' &&
  typeof value.id === 'string' &&
  (value.subcategory === null || typeof value.subcategory === 'string') &&
  typeof value.question === 'string' &&
  typeof value.answer === 'string' &&
  // 問答卡片的連結只能是勞動部原頁面
  typeof value.sourceUrl === 'string' &&
  value.sourceUrl.startsWith('https://www.mol.gov.tw/') &&
  (value.updated === null || typeof value.updated === 'string') &&
  typeof value.similarity === 'number';

const isInterp = (value: unknown): value is RetrievedInterp =>
  isRecord(value) &&
  typeof value.label === 'string' &&
  typeof value.id === 'string' &&
  typeof value.docNo === 'string' &&
  typeof value.issuer === 'string' &&
  (value.issuedOn === null || typeof value.issuedOn === 'string') &&
  typeof value.subject === 'string' &&
  typeof value.body === 'string' &&
  Array.isArray(value.relatedKeys) &&
  value.relatedKeys.every((key: unknown) => typeof key === 'string') &&
  // 函釋卡片的連結只能是勞動法令查詢系統
  typeof value.sourceUrl === 'string' &&
  value.sourceUrl.startsWith('https://laws.mol.gov.tw/') &&
  typeof value.similarity === 'number';

const isWage = (value: unknown): value is WageNotice =>
  isRecord(value) &&
  typeof value.label === 'string' &&
  (value.status === 'current' || value.status === 'upcoming') &&
  (value.name === '最低工資' || value.name === '基本工資') &&
  typeof value.announcedOn === 'string' &&
  typeof value.effectiveOn === 'string' &&
  typeof value.monthly === 'number' &&
  typeof value.hourly === 'number' &&
  // 公告卡片的連結只能是勞動部網站
  typeof value.sourceUrl === 'string' &&
  value.sourceUrl.startsWith('https://www.mol.gov.tw/') &&
  typeof value.checkedAt === 'string';

/** 驗證 data/popular-answers.json；格式不符時丟出錯誤。 */
export function parsePopularAnswers(raw: unknown): PopularAnswer[] {
  if (!Array.isArray(raw)) throw new Error('popular-answers.json 必須是陣列');
  return raw.map((item: unknown, index) => {
    if (!isRecord(item) || typeof item.question !== 'string' || typeof item.answer !== 'string' || typeof item.generatedAt !== 'string') {
      throw new Error(`popular-answers.json 第 ${index} 筆缺少 question、answer 或 generatedAt`);
    }
    if (!Array.isArray(item.articles) || !item.articles.every(isArticle)) throw new Error(`popular-answers.json 第 ${index} 筆的 articles 格式不符`);
    const faqs: unknown = item.faqs ?? [];
    if (!Array.isArray(faqs) || !faqs.every(isFaq)) throw new Error(`popular-answers.json 第 ${index} 筆的 faqs 格式不符`);
    const interps: unknown = item.interps ?? [];
    if (!Array.isArray(interps) || !interps.every(isInterp)) throw new Error(`popular-answers.json 第 ${index} 筆的 interps 格式不符`);
    const wages: unknown = item.wages ?? [];
    if (!Array.isArray(wages) || !wages.every(isWage)) throw new Error(`popular-answers.json 第 ${index} 筆的 wages 格式不符`);
    if (item.model !== null && typeof item.model !== 'string') throw new Error(`popular-answers.json 第 ${index} 筆的 model 格式不符`);
    return { question: item.question, answer: item.answer, articles: item.articles, faqs, interps, wages, model: item.model, generatedAt: item.generatedAt };
  });
}

/**
 * 預先產生的回答還能不能用：沒帶最低工資公告的永遠可以；帶了公告的，要和今天挑出的公告（currentWages）相同，
 * 否則金額或「現在生效」已經過時，對話區改成即時回答（PLAN.md §8 第 14 步）。
 */
export function isPopularCurrent(popular: Pick<PopularAnswer, 'wages'>, currentWages: readonly WageNotice[]): boolean {
  return popular.wages.length === 0 || sameWageNotices(popular.wages, currentWages);
}

/** 問題和熱門問題完全相同（忽略前後空白）時回傳預先產生的回答。 */
export function findPopularAnswer(answers: readonly PopularAnswer[], question: string): PopularAnswer | undefined {
  const normalized = question.trim();
  return answers.find((answer) => answer.question === normalized);
}

/** 熱門問題的靜態頁代稱；不是熱門問題時回傳 undefined。 */
export function popularSlug(question: string): string | undefined {
  return POPULAR_SLUGS[question];
}

/** 依代稱找預先產生的回答；代稱不存在或還沒產生回答時回傳 undefined（頁面回 404）。 */
export function findPopularBySlug(answers: readonly PopularAnswer[], slug: string): PopularAnswer | undefined {
  const question = Object.keys(POPULAR_SLUGS).find((key) => POPULAR_SLUGS[key] === slug);
  return question === undefined ? undefined : answers.find((answer) => answer.question === question);
}

/**
 * 靜態頁的 meta description：回答去掉括號裡的條號與代號標註，取開頭 maxLength 字。
 * 只用在搜尋結果與分享預覽的摘要，頁面本文仍顯示完整回答與標註。
 */
export function popularDescription(answer: string, maxLength = 110): string {
  const plain = answer
    .replace(/（[^（）]*(第\s*[\d-]+\s*條|勞動部問答|勞動部函釋|勞動部公告)[^（）]*）/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > maxLength ? `${plain.slice(0, maxLength)}…` : plain;
}

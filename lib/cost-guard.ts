import { createHash, createHmac } from 'node:crypto';
import { articleKey } from '@/lib/article-ref';
import type { RetrievedArticle, RetrievedFaq, RetrievedInterp, WageNotice } from '@/lib/chat-types';
import { isLongQuestion } from '@/lib/chat-request';

/**
 * 成本保護（PLAN.md §5.4）的純邏輯：限流參數、IP 雜湊、回答快取的鍵。
 * 連資料庫的部分在 lib/cost-guard-db.ts。
 */

export type RateLimitKind = 'chat' | 'screenshot';

/** 每個 IP 的請求上限；熱門問題不算（不花額度）。 */
export const RATE_LIMITS: Record<RateLimitKind, { perMinute: number; perDay: number }> = {
  chat: { perMinute: 6, perDay: 40 },
  screenshot: { perMinute: 3, perDay: 10 },
};

/** 全站每天（臺灣時間）最多呼叫幾次 LLM（回答與截圖整理合計）；可用環境變數 DAILY_LLM_LIMIT 調整。 */
export const DEFAULT_DAILY_LLM_LIMIT = 300;

/**
 * 回答快取的相似度門檻。檢索結果必須完全相同才會比對，這個門檻再擋掉「用到同一組條文、但問的是不同事」的情況
 * （例如「特休幾天」和「特休沒休完怎麼辦」）。先設保守的值，之後依 log 裡的 similarity 調整。
 */
export const ANSWER_CACHE_MIN_SIMILARITY = 0.95;

/** 改了快取的格式或判斷方式時加一，讓舊快取全部失效。 */
const ANSWER_CACHE_VERSION = 1;

export function dailyLlmLimit(env: string | undefined): number {
  if (env === undefined || env.trim() === '') return DEFAULT_DAILY_LLM_LIMIT;
  const value = Number(env);
  return Number.isInteger(value) && value >= 0 ? value : DEFAULT_DAILY_LLM_LIMIT;
}

/** 取用戶端 IP：Vercel 會設 x-forwarded-for（第一個是用戶端）與 x-real-ip。取不到時回 null。 */
export function clientIp(headers: Headers): string | null {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (forwarded) return forwarded;
  const real = headers.get('x-real-ip')?.trim();
  return real || null;
}

/** IP 只存 HMAC 雜湊，不存原始 IP；金鑰用 server 端的機密，資料庫外洩也無法反查 IP。 */
export function hashIp(ip: string, secret: string): string {
  return createHmac('sha256', secret).update(`ip:${ip}`).digest('hex');
}

export function rateLimitReply(reason: 'minute' | 'day'): string {
  return reason === 'minute' ? '提問太頻繁了，請等一分鐘再試。' : '今天的提問次數已達上限，請明天再來。這個網站是公益服務，為了控制成本，每個人每天可以問的題數有限，謝謝體諒。';
}

/** 全站當天的 LLM 額度用完時的回覆；條文、問答、函釋卡片照樣顯示。 */
export const BUDGET_EXCEEDED_REPLY = '今天的 AI 白話說明額度已經用完（臺灣時間每天 0 點重設）。下方列出這個問題檢索到的相關條文，請直接參考條文原文；也可以改用條號查詢（例如「勞基法第 38 條」）。';

/** Gemini 專案超過每月花費上限時的回覆：和每日額度用完一樣，只顯示檢索到的條文卡片。不寫重設時間（上限由 Google 後台設定）。 */
export const SPENDING_CAP_REPLY = '目前 AI 白話說明的使用額度已達上限，暫時無法產生說明。下方列出這個問題檢索到的相關條文，請直接參考條文原文；也可以改用條號查詢（例如「勞基法第 38 條」）。';

/** 錯誤裡可能帶有說明文字的欄位：重試錯誤（RetryError）會把原本的錯誤放在 lastError、errors，API 錯誤的原文在 responseBody。 */
const NESTED_ERROR_KEYS = ['lastError', 'errors', 'cause'] as const;

function errorTexts(error: unknown, depth = 0): string[] {
  if (depth > 4 || error === null || error === undefined) return [];
  if (typeof error === 'string') return [error];
  if (Array.isArray(error)) return error.flatMap((item) => errorTexts(item, depth + 1));
  if (typeof error !== 'object') return [];
  const record = error as Record<string, unknown>;
  const texts = ['message', 'responseBody'].flatMap((key) => (typeof record[key] === 'string' ? [record[key]] : []));
  return [...texts, ...NESTED_ERROR_KEYS.flatMap((key) => errorTexts(record[key], depth + 1))];
}

/**
 * Gemini 回報專案超過（或快要超過）每月花費上限：「exceeded its monthly spending cap」「temporarily rate-limited to prevent exceeding its monthly spending cap」。
 * 一般的每分鐘速率限制不算（稍後重試就好）。
 */
export function isSpendingCapError(error: unknown): boolean {
  return errorTexts(error).some((text) => /spending cap/i.test(text));
}

/** 只快取對話第一題、而且是短問題：追問的回答依賴前文；長問題多半是個案情境，不會重複，也可能含個人資料。 */
export function shouldUseAnswerCache(question: string, historyLength: number): boolean {
  return historyLength === 0 && !isLongQuestion(question);
}

export interface AnswerCacheSources {
  model: string;
  system: string;
  articles: readonly RetrievedArticle[];
  faqs: readonly RetrievedFaq[];
  interps: readonly RetrievedInterp[];
  /** 勞動部最低工資公告；跨過生效日時帶入的公告（與代號）會變，快取就不會命中 */
  wages?: readonly WageNotice[];
}

/**
 * 回答快取的鍵：模型、system prompt 與這一輪送進 prompt 的來源（含順序、代號與內容）完全相同才會一樣。
 * 所以命中的舊回答裡的條號、問答代號、函釋代號一定對得上這一輪的卡片；修法、改 prompt、換模型後自然不再命中。
 */
export function answerCacheKey({ model, system, articles, faqs, interps, wages = [] }: AnswerCacheSources): string {
  const payload = JSON.stringify({
    v: ANSWER_CACHE_VERSION,
    model,
    system,
    articles: articles.map((article) => [articleKey(article.lawName, article.articleNo), article.content]),
    faqs: faqs.map((faq) => [faq.label, faq.id, faq.question, faq.answer]),
    interps: interps.map((interp) => [interp.label, interp.id, interp.subject, interp.body]),
    wages: wages.map((wage) => [wage.label, wage.status, wage.name, wage.effectiveOn, wage.monthly, wage.hourly]),
  });
  return createHash('sha256').update(payload).digest('hex');
}

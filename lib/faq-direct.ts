import type { RetrievedFaq } from '@/lib/chat-types';

/**
 * 問到勞動部常見問答時直接顯示原文（PLAN.md §8 第 16 步）的判斷與回覆格式。純函式，不連資料庫。
 * 只有對話第一題、而且不是一次問好幾題時才判斷（lib/rag.ts）；過門檻時不呼叫 LLM，回覆就是問答原文。
 */

export interface FaqDirectSettings {
  /** 第一名的相似度至少這麼高 */
  minSimilarity: number;
  /** 第一名至少要贏第二名這麼多（避免兩則問答一樣像） */
  minMargin: number;
}

/**
 * 2026-12-31 使用者決定（eval/results/2026-12-31-faq-direct.json）：相似度 0.80、領先第二名 0.02。
 * 測試題裡沒有顯示錯的問答，口語版 57% 會直接顯示；自擬題最高 0.796。
 */
export const FAQ_DIRECT_SETTINGS: FaqDirectSettings = { minSimilarity: 0.8, minMargin: 0.02 };

/** 依相似度由高到低排好的問答，第一名過門檻、也明顯贏過第二名時回傳第一名，否則回傳 null。 */
export function pickDirectFaq<T extends { similarity: number }>(rows: readonly T[], settings: FaqDirectSettings): T | null {
  const [first, second] = rows;
  if (first === undefined || first.similarity < settings.minSimilarity) return null;
  if (second !== undefined && first.similarity - second.similarity < settings.minMargin) return null;
  return first;
}

/**
 * 問答引用的法規裡，在問答更新日期之後修正過的（日期都是 YYYY-MM-DD）。條號鍵格式「勞動基準法:42」。
 * 問答沒有更新日期時，有修正日期的法規都算（不知道問答多舊，保守處理）；沒有修正日期的法規不算。
 */
export function lawsAmendedAfter(citedKeys: readonly string[], faqUpdated: string | null, lawModified: ReadonlyMap<string, string | null>): string[] {
  const laws = [...new Set(citedKeys.map((key) => key.split(':')[0]))];
  return laws.filter((law) => {
    const modified = lawModified.get(law) ?? null;
    return modified !== null && (faqUpdated === null || modified > faqUpdated);
  });
}

/** 修正過的法規與修正日期 */
export interface AmendedLaw {
  name: string;
  modifiedAt: string;
}

/**
 * 直接顯示原文的回覆：開頭標明是勞動部的說明、不是法律條文，並帶「勞動部問答 A」代號（問答卡片與引用檢查用）；
 * 引用的法規在問答更新後修正過時加一行提醒。原文不改寫、不摘要。
 */
export function formatDirectFaqReply(faq: Pick<RetrievedFaq, 'label' | 'question' | 'answer' | 'updated'>, amended: readonly AmendedLaw[]): string {
  const lines = [`以下是勞動部常見問答的原文（勞動部問答 ${faq.label}${faq.updated ? `，更新日期 ${faq.updated}` : ''}），是勞動部的說明，不是法律條文；條文以下方的現行條文為準。`];
  if (amended.length > 0) {
    lines.push(`提醒：這則問答更新後，${amended.map((law) => `${law.name}曾修正（${law.modifiedAt}）`).join('、')}，內容可能和現行條文不同。`);
  }
  return `${lines.join('\n')}\n\n問：${faq.question}\n\n答：${faq.answer.trim()}`;
}

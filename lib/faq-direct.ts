/**
 * 問到勞動部常見問答時直接顯示原文（PLAN.md §8 第 16 步，草案）的判斷邏輯。純函式，不連資料庫。
 * 門檻與差距由評測決定（eval/faq-direct.eval.ts），還沒用在線上。
 */

export interface FaqDirectSettings {
  /** 第一名的相似度至少這麼高 */
  minSimilarity: number;
  /** 第一名至少要贏第二名這麼多（避免兩則問答一樣像） */
  minMargin: number;
}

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

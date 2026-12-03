import { findCitations } from '@/lib/citations';

/**
 * 條文檢索文字擴充（PLAN.md §6.3，2026-12-03 評估後沒有採用）：把引用這條的勞動部問答問題、函釋主旨補進條文的檢索文字，
 * 讓口語問法比較容易對上條文。只影響向量檢索，不送進回答的 prompt、不顯示在卡片上。
 * 這裡是純函式；資料都來自已同步的勞動部問答（mol_faqs，不含 held-out）與函釋（mol_interpretations）。
 */

export interface EnrichmentLimits {
  /** 每條最多補幾則問答問題 */
  maxFaqs: number;
  /** 每條最多補幾則函釋主旨 */
  maxInterps: number;
  /** 每則問題或主旨最多幾個字 */
  maxItemLength: number;
}

export const ENRICHMENT_LIMITS: EnrichmentLimits = { maxFaqs: 8, maxInterps: 8, maxItemLength: 60 };

/** 勞動部問答答案裡引用的條號鍵（有寫法規名稱、或沿用前一個條號法規的才算），不重複。 */
export function faqCitedKeys(answer: string): string[] {
  const keys: string[] = [];
  for (const citation of findCitations(answer, new Set())) {
    if (citation.key !== null && !keys.includes(citation.key)) keys.push(citation.key);
  }
  return keys;
}

const clip = (text: string, maxLength: number) => {
  const oneLine = text.replace(/\s+/gu, ' ').trim();
  return oneLine.length > maxLength ? oneLine.slice(0, maxLength) : oneLine;
};

/** 原本的檢索文字後面補上「相關問答」「相關函釋」兩行；沒有可補的就原樣回傳。 */
export function buildEnrichedSearchText(searchText: string, faqQuestions: readonly string[], interpSubjects: readonly string[], limits: EnrichmentLimits = ENRICHMENT_LIMITS): string {
  const unique = (items: readonly string[], max: number) => [...new Set(items.map((item) => clip(item, limits.maxItemLength)).filter((item) => item.length > 0))].slice(0, max);
  const faqs = unique(faqQuestions, limits.maxFaqs);
  const interps = unique(interpSubjects, limits.maxInterps);
  const lines = [searchText];
  if (faqs.length > 0) lines.push(`相關問答：${faqs.join('；')}`);
  if (interps.length > 0) lines.push(`相關函釋：${interps.join('；')}`);
  return lines.join('\n');
}

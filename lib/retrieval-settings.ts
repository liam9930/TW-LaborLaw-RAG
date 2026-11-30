import type { RetrievalSettings } from '@/lib/hybrid';

/** 純向量（第 3 步的設定，也是第 4 步評測的基準）。 */
export const VECTOR_ONLY: RetrievalSettings = {
  useExact: false,
  useKeyword: false,
  candidateCount: 8,
  limit: 5,
  rrfK: 60,
  // 2026-11-27 實測，相關問題第一名約 0.73–0.83，無關問題（天氣、拉麵、房貸）最高約 0.56，先取中間值
  minSimilarity: 0.62,
  minKeywordScore: 0.3,
};

/**
 * 線上使用的設定。改動要用 pnpm eval retrieval 的數字佐證（PLAN.md §6）。
 * 條號精確比對是硬規則（問題提到的條號永遠排最前面）；trigram 在 2026-11-27 的評測沒有提升，先不開（見 PLAN.md §8 第 4 步）。
 * 送進 prompt 的條數 5 → 8（2026-11-30 使用者決定）：加入 6 部法規後，原本 3 部法規的題目前 5 名平均被新法規佔走 1.9 條，
 * Recall@5 從 83.7% 降到 76.4%；取 8 條時是 81.2%（見 PLAN.md §8 第 6 步）。
 */
export const RETRIEVAL_SETTINGS: RetrievalSettings = { ...VECTOR_ONLY, useExact: true, limit: 8 };

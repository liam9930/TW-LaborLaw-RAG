import type { RetrievedFaq } from '@/lib/chat-types';

/**
 * 勞動部常見問答（PLAN.md §8 第 9 步）的純函式：挑選、編代號、prompt 格式、引用檢查。
 * 檢索（連資料庫）在 lib/retrieve.ts。
 */

export interface FaqSettings {
  /** 最多送幾題 */
  count: number;
  /** 相似度低於這個值的不採用。2026-11-30 實測（當時 held-out 不在資料庫）：held-out 勞動部問題的第一名約 0.70–0.86，無關問題（天氣、拉麵、護照）最高約 0.61 */
  minSimilarity: number;
  /** 送進 prompt 時答案最多幾個字（少數問答整頁超過一萬字） */
  maxAnswerChars: number;
  /** 一次問好幾個問題時（lib/question-split.ts 拆出兩題以上），最多送幾題 */
  maxMultiCount: number;
}

export const FAQ_SETTINGS: FaqSettings = { count: 2, minSimilarity: 0.7, maxAnswerChars: 800, maxMultiCount: 3 };

/** 不採用問答（評測「加入問答前」的對照組）。 */
export const NO_FAQ: FaqSettings = { ...FAQ_SETTINGS, count: 0 };

export const FAQ_LABELS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

export type FaqRow = Omit<RetrievedFaq, 'label'>;

/** 依相似度挑出要送的問答（已排序），依序編代號 A、B…。 */
export function selectFaqs(rows: readonly FaqRow[], settings: FaqSettings): RetrievedFaq[] {
  return selectFaqsForParts([rows], settings);
}

/**
 * 一次問好幾個問題時，每一小題各自檢索的結果輪流取（第 1 小題第 1 名、第 2 小題第 1 名、第 1 小題第 2 名…），
 * 避免相似度較高的一題把問答名額佔滿、另一題沒有問答可參考。只有一份結果時等同依序取前 count 題。
 */
export function selectFaqsForParts(lists: readonly (readonly FaqRow[])[], settings: FaqSettings): RetrievedFaq[] {
  if (settings.count === 0) return [];
  const max = Math.min(lists.length > 1 ? settings.maxMultiCount : settings.count, FAQ_LABELS.length);
  const passing = lists.map((rows) => rows.filter((row) => row.similarity >= settings.minSimilarity));
  const selected: FaqRow[] = [];
  const depth = Math.max(0, ...passing.map((rows) => rows.length));
  for (let rank = 0; rank < depth; rank++) {
    for (const rows of passing) {
      const row = rows[rank];
      if (row && selected.length < max && !selected.some((picked) => picked.id === row.id)) selected.push(row);
    }
  }
  return selected.map((row, index) => ({ ...row, label: FAQ_LABELS[index] }));
}

/** 答案太長時截斷，結尾標示「（以下省略）」。 */
export function truncateAnswer(answer: string, maxChars: number): string {
  return answer.length <= maxChars ? answer : `${answer.slice(0, maxChars)}…（以下省略）`;
}

/** 問答在 prompt 中的格式。 */
export function formatFaq(faq: RetrievedFaq, maxChars: number): string {
  return `[勞動部問答 ${faq.label}]${faq.updated ? `（更新日期 ${faq.updated}）` : ''}\n問題：${faq.question}\n答案：${truncateAnswer(faq.answer, maxChars)}`;
}

/** 回答中的問答標註，例如「（勞動部問答 A）」。 */
export interface FaqCitation {
  start: number;
  end: number;
  text: string;
  label: string;
  /** 代號是這一輪送進 prompt 的問答 */
  verified: boolean;
}

const FAQ_CITATION_PATTERN = /勞動部問答\s*([A-Z])/g;

export function findFaqCitations(answer: string, labels: ReadonlySet<string>): FaqCitation[] {
  return [...answer.matchAll(FAQ_CITATION_PATTERN)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
    text: match[0],
    label: match[1],
    verified: labels.has(match[1]),
  }));
}

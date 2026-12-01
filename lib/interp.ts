import type { RetrievedInterp } from '@/lib/chat-types';
import { FAQ_LABELS } from '@/lib/faq';
import { citationName, LAWS } from '@/lib/laws';

/**
 * 勞動部函釋（PLAN.md §8 第 10 步）的純函式：挑選、編代號、prompt 格式、引用檢查。
 * 檢索（連資料庫）在 lib/retrieve.ts。
 */

export interface InterpSettings {
  /** 最多送幾筆 */
  count: number;
  /** 「檢索到的條文帶出函釋」只看前幾條條文 */
  sourceArticleCount: number;
  /** 從條文帶出的函釋，相似度低於這個值的不採用 */
  minLinkedSimilarity: number;
  /** 整體向量檢索（不限條文）的函釋，相似度低於這個值的不採用（要比帶出的嚴，避免不相干的函釋） */
  minSimilarity: number;
  /** 送進 prompt 時「主旨、說明」最多幾個字（要旨全部送） */
  maxBodyChars: number;
}

export const INTERP_SETTINGS: InterpSettings = { count: 2, sourceArticleCount: 3, minLinkedSimilarity: 0.7, minSimilarity: 0.75, maxBodyChars: 400 };

/** 不採用函釋（評測「加入函釋前」的對照組）。 */
export const NO_INTERP: InterpSettings = { ...INTERP_SETTINGS, count: 0 };

export type InterpRow = Omit<RetrievedInterp, 'label'>;

/**
 * 合併兩種來源：先取「檢索到的條文帶出的函釋」（相關法條對得上，比較準），不足再補整體向量檢索的結果；
 * 各自套門檻、去重，依序編代號 A、B…。兩份都已依相似度排序。
 */
export function selectInterps(linked: readonly InterpRow[], global: readonly InterpRow[], settings: InterpSettings): RetrievedInterp[] {
  if (settings.count === 0) return [];
  const selected: InterpRow[] = [];
  const candidates = [...linked.filter((row) => row.similarity >= settings.minLinkedSimilarity), ...global.filter((row) => row.similarity >= settings.minSimilarity)];
  for (const row of candidates) {
    if (selected.length >= Math.min(settings.count, FAQ_LABELS.length)) break;
    if (!selected.some((picked) => picked.id === row.id)) selected.push(row);
  }
  return selected.map((row, index) => ({ ...row, label: FAQ_LABELS[index] }));
}

/** 說明太長時截斷，結尾標示「（以下省略）」。 */
export function truncateBody(body: string, maxChars: number): string {
  return body.length <= maxChars ? body : `${body.slice(0, maxChars)}…（以下省略）`;
}

/**
 * 函釋的相關法條中，這一輪「條文」區塊也有的條號，寫成回答引用的格式（例如「勞基法第 38 條」）。
 * 讓 prompt 把函釋綁到具體條號，模型才會先講條文再講函釋（PLAN.md §8 第 10 步評測）。
 */
export function relatedArticleCitations(interp: Pick<RetrievedInterp, 'relatedKeys'>, articleKeys: ReadonlySet<string>): string[] {
  return interp.relatedKeys
    .filter((key) => articleKeys.has(key))
    .map((key) => {
      const separator = key.lastIndexOf(':');
      const lawName = key.slice(0, separator);
      const law = LAWS.find((candidate) => candidate.name === lawName);
      return `${law ? citationName(law) : lawName}第 ${key.slice(separator + 1)} 條`;
    });
}

/** 函釋在 prompt 中的格式；articleKeys 是這一輪送進「條文」區塊的條號，用來列出函釋的相關條文。 */
export function formatInterp(interp: RetrievedInterp, maxBodyChars: number, articleKeys: ReadonlySet<string> = new Set()): string {
  const related = relatedArticleCitations(interp, articleKeys);
  const relatedLine = related.length === 0 ? '相關條文：「條文」區塊裡沒有' : `相關條文：${related.join('、')}`;
  return `[勞動部函釋 ${interp.label}]${interp.docNo}（${interp.issuedOn ?? '日期不詳'}）\n${relatedLine}\n要旨：${interp.subject}\n${truncateBody(interp.body, maxBodyChars)}`;
}

/** 回答中的函釋標註，例如「（勞動部函釋 A）」。 */
export interface InterpCitation {
  start: number;
  end: number;
  text: string;
  label: string;
  /** 代號是這一輪送進 prompt 的函釋 */
  verified: boolean;
}

const INTERP_CITATION_PATTERN = /勞動部函釋\s*([A-Z])/g;

export function findInterpCitations(answer: string, labels: ReadonlySet<string>): InterpCitation[] {
  return [...answer.matchAll(INTERP_CITATION_PATTERN)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
    text: match[0],
    label: match[1],
    verified: labels.has(match[1]),
  }));
}

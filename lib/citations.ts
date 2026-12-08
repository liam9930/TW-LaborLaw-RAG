import { articleKey, buildArticleNo, NUMBER_PATTERN } from '@/lib/article-ref';
import type { FaqCitation } from '@/lib/faq';
import type { InterpCitation } from '@/lib/interp';
import { findLaw, LAW_NAME_PATTERN } from '@/lib/laws';
import type { WageCitation } from '@/lib/minimum-wage';

/**
 * 引用檢查（PLAN.md §5.3）：解析回答中的條號標註，跟這一輪的檢索結果比對。
 * 不在檢索結果裡的條號是「無法驗證」，前端不做成可點的標籤。
 */
export interface Citation {
  /** 在回答中的起訖位置（UTF-16 index，可直接用 slice） */
  start: number;
  end: number;
  /** 回答中的原文，例如「勞基法第 32 條」 */
  text: string;
  /** 法規全名；回答沒寫、也無法從前一個條號沿用時為 null */
  lawName: string | null;
  articleNo: string;
  /** 例如「勞動基準法:32」；不知道法規時為 null */
  key: string | null;
  /** 條號在這一輪的檢索結果裡 */
  verified: boolean;
}

const DASH = '[-－‐]';

const CITATION_PATTERN = new RegExp(`(?:(${LAW_NAME_PATTERN})\\s*)?第\\s*(${NUMBER_PATTERN})(?:\\s*${DASH}\\s*(${NUMBER_PATTERN}))?\\s*條(?:\\s*之\\s*(${NUMBER_PATTERN}))?`, 'gu');

/** 兩個條號之間只有「、」「及」或項款時，後面的條號沿用前面的法規，例如「勞基法第 32 條第 1 項、第 24 條」。 */
const CONTINUATION_PATTERN = new RegExp(`^(?:\\s*第\\s*(?:${NUMBER_PATTERN})\\s*[項款目])*\\s*[、,，及與和或]\\s*$`, 'u');

export function findCitations(answer: string, retrievedKeys: ReadonlySet<string>): Citation[] {
  const citations: Citation[] = [];
  for (const match of answer.matchAll(CITATION_PATTERN)) {
    const [text, lawText, main, dashSub, trailingSub] = match;
    const articleNo = buildArticleNo(main, dashSub ?? trailingSub);
    if (articleNo === null) continue;

    const start = match.index;
    const previous = citations.at(-1);
    let lawName = lawText === undefined ? null : (findLaw(lawText)?.name ?? null);
    if (lawName === null && lawText === undefined && previous?.lawName && CONTINUATION_PATTERN.test(answer.slice(previous.end, start))) {
      lawName = previous.lawName;
    }

    const key = lawName === null ? null : articleKey(lawName, articleNo);
    citations.push({ start, end: start + text.length, text, lawName, articleNo, key, verified: key !== null && retrievedKeys.has(key) });
  }
  return citations;
}

export type AnswerSegment =
  | { type: 'text'; text: string }
  | { type: 'citation'; citation: Citation }
  | { type: 'faq'; citation: FaqCitation }
  | { type: 'interp'; citation: InterpCitation }
  | { type: 'wage'; citation: WageCitation };

/** 把回答切成一般文字、條號標註、勞動部問答、函釋與最低工資公告標註，前端據此畫出標籤。 */
export function segmentAnswer(
  answer: string,
  citations: readonly Citation[],
  faqCitations: readonly FaqCitation[] = [],
  interpCitations: readonly InterpCitation[] = [],
  wageCitations: readonly WageCitation[] = [],
): AnswerSegment[] {
  const marks: (AnswerSegment & { start: number; end: number })[] = [
    ...citations.map((citation) => ({ type: 'citation' as const, citation, start: citation.start, end: citation.end })),
    ...faqCitations.map((citation) => ({ type: 'faq' as const, citation, start: citation.start, end: citation.end })),
    ...interpCitations.map((citation) => ({ type: 'interp' as const, citation, start: citation.start, end: citation.end })),
    ...wageCitations.map((citation) => ({ type: 'wage' as const, citation, start: citation.start, end: citation.end })),
  ].sort((a, b) => a.start - b.start);
  const segments: AnswerSegment[] = [];
  let cursor = 0;
  for (const { start, end, ...segment } of marks) {
    if (start < cursor) continue;
    if (start > cursor) segments.push({ type: 'text', text: answer.slice(cursor, start) });
    segments.push(segment);
    cursor = end;
  }
  if (cursor < answer.length) segments.push({ type: 'text', text: answer.slice(cursor) });
  return segments;
}

/** 引用正確率：通過檢查的條號占全部條號的比例；回答沒有任何條號時回傳 null（PLAN.md §6.1）。 */
export function citationAccuracy(citations: readonly Citation[]): number | null {
  if (citations.length === 0) return null;
  return citations.filter((citation) => citation.verified).length / citations.length;
}

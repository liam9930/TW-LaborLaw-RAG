import type { AnswerSegment } from '@/lib/citations';

/** 句尾：句號、驚嘆號、問號或換行，連同後面的引號 */
const SENTENCE_END = /[。！？!?\n]+[」』]*/gu;

/** 只有標註與括號、標點的片段（例如「。」後面才補的「（勞基法第 38 條）」） */
const MARKS_ONLY = /^[\s（）()、，,。；;及與和或]*$/u;

const isTrailingMarks = (group: readonly AnswerSegment[]) => group.some((segment) => segment.type !== 'text') && group.every((segment) => segment.type !== 'text' || MARKS_ONLY.test(segment.text));

/**
 * 把 segmentAnswer 的結果依句子分組，讓前端滑過卡片時標出引用它的句子。
 * 標註留在所屬的句子裡；寫在句號後面、自成一段的標註併回前一句。
 * 串流中文字只會變長，前面的分組不變。
 */
export function groupSentences(segments: readonly AnswerSegment[]): AnswerSegment[][] {
  const groups: AnswerSegment[][] = [];
  let current: AnswerSegment[] = [];
  const flush = () => {
    if (current.length > 0) groups.push(current);
    current = [];
  };

  for (const segment of segments) {
    if (segment.type !== 'text') {
      current.push(segment);
      continue;
    }
    let cursor = 0;
    for (const match of segment.text.matchAll(SENTENCE_END)) {
      const end = match.index + match[0].length;
      current.push({ type: 'text', text: segment.text.slice(cursor, end) });
      cursor = end;
      flush();
    }
    if (cursor < segment.text.length) current.push({ type: 'text', text: segment.text.slice(cursor) });
  }
  flush();

  const merged: AnswerSegment[][] = [];
  for (const group of groups) {
    const previous = merged.at(-1);
    if (previous && isTrailingMarks(group)) previous.push(...group);
    else merged.push(group);
  }
  return merged;
}

/** 標註指向的來源（條文、問答、函釋、最低工資公告分開）；沒通過引用檢查的回傳 null */
function sourceOf(segment: AnswerSegment): string | null {
  if (segment.type === 'text' || !segment.citation.verified) return null;
  if (segment.type === 'faq') return `faq:${segment.citation.label}`;
  if (segment.type === 'interp') return `interp:${segment.citation.label}`;
  if (segment.type === 'wage') return `wage:${segment.citation.label}`;
  return segment.citation.key === null ? null : `article:${segment.citation.key}`;
}

/** 一句裡唯一的標註來源；沒有標註、有好幾個標註或沒通過檢查時為 null */
function singleSource(group: readonly AnswerSegment[]): string | null {
  const marks = group.filter((segment) => segment.type !== 'text');
  return marks.length === 1 ? sourceOf(marks[0]) : null;
}

/**
 * 每一句的標註是不是跟前一句一樣（「同上」）：
 * 兩句都只有一個通過引用檢查的標註，而且指向同一個來源時為 true，前端把後面那個標籤縮成「同上」，
 * 避免條列時每一點都重複一長串「勞基法第 38 條」。中間隔了沒有標註的句子就重新算。
 */
export function sameAsPrevious(groups: readonly (readonly AnswerSegment[])[]): boolean[] {
  return groups.map((group, index) => {
    if (index === 0) return false;
    const source = singleSource(group);
    return source !== null && source === singleSource(groups[index - 1]);
  });
}

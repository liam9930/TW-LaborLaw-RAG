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

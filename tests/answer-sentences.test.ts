import { describe, expect, it } from 'vitest';
import { groupSentences } from '@/lib/answer-sentences';
import { findCitations, segmentAnswer } from '@/lib/citations';

const retrieved = new Set(['勞動基準法:32', '勞動基準法:24', '勞動基準法:38']);

/** 每一句還原成文字，方便比對 */
const sentences = (answer: string) =>
  groupSentences(segmentAnswer(answer, findCitations(answer, retrieved))).map((group) => group.map((segment) => (segment.type === 'text' ? segment.text : `[${segment.citation.text}]`)).join(''));

describe('groupSentences', () => {
  it('依句號、問號、換行分句，標註留在所屬的句子', () => {
    expect(sentences('延長工時要經過同意（勞基法第 32 條）。加班費另計（勞基法第 24 條）！要怎麼算？\n看下面')).toEqual([
      '延長工時要經過同意（[勞基法第 32 條]）。',
      '加班費另計（[勞基法第 24 條]）！',
      '要怎麼算？\n',
      '看下面',
    ]);
  });

  it('寫在句號後面的標註併回前一句', () => {
    expect(sentences('特休依年資計算。（勞基法第 38 條）\n另外要注意。')).toEqual(['特休依年資計算。（[勞基法第 38 條]）\n', '另外要注意。']);
  });

  it('一句裡有好幾個條號時都在同一句', () => {
    expect(sentences('（勞基法第 32 條第 1 項、第 24 條）都要看。下一句')).toEqual(['（[勞基法第 32 條]第 1 項、[第 24 條]）都要看。', '下一句']);
  });

  it('引號跟著句尾', () => {
    expect(sentences('勞動部說「應加倍發給。」接著說明')).toEqual(['勞動部說「應加倍發給。」', '接著說明']);
  });

  it('沒有標註的純標點不併回前一句', () => {
    expect(sentences('第一句。\n\n第二句')).toEqual(['第一句。\n\n', '第二句']);
  });

  it('空字串沒有句子', () => {
    expect(groupSentences([])).toEqual([]);
  });
});

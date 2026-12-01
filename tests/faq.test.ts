import { describe, expect, it } from 'vitest';
import { FAQ_SETTINGS, findFaqCitations, formatFaq, selectFaqs, selectFaqsForParts, truncateAnswer, type FaqRow } from '@/lib/faq';

const row = (id: string, similarity: number): FaqRow => ({
  id,
  subcategory: '工資',
  question: `問題 ${id}`,
  answer: `答案 ${id}`,
  sourceUrl: `https://www.mol.gov.tw/x/${id}/post`,
  updated: '2026-04-15',
  similarity,
});

describe('selectFaqs', () => {
  it('過門檻的前幾題依序編代號', () => {
    const selected = selectFaqs([row('1', 0.82), row('2', 0.75), row('3', 0.71)], FAQ_SETTINGS);
    expect(selected.map((faq) => [faq.id, faq.label])).toEqual([
      ['1', 'A'],
      ['2', 'B'],
    ]);
  });

  it('低於門檻的不採用；count 為 0 時不送', () => {
    expect(selectFaqs([row('1', 0.65)], FAQ_SETTINGS)).toEqual([]);
    expect(selectFaqs([row('1', 0.9)], { ...FAQ_SETTINGS, count: 0 })).toEqual([]);
  });
});

describe('selectFaqsForParts', () => {
  it('每一小題輪流取，不讓相似度高的一題佔滿名額', () => {
    const typhoon = [row('颱風 1', 0.74), row('颱風 2', 0.73)];
    const severance = [row('資遣 1', 0.85), row('資遣 2', 0.78)];
    expect(selectFaqsForParts([typhoon, severance], FAQ_SETTINGS).map((faq) => [faq.id, faq.label])).toEqual([
      ['颱風 1', 'A'],
      ['資遣 1', 'B'],
      ['颱風 2', 'C'],
    ]);
  });

  it('同一題問答不重複；低於門檻的小題略過', () => {
    const selected = selectFaqsForParts(
      [
        [row('1', 0.8), row('2', 0.75)],
        [row('1', 0.82), row('3', 0.6)],
      ],
      FAQ_SETTINGS,
    );
    expect(selected.map((faq) => faq.id)).toEqual(['1', '2']);
  });

  it('只有一份結果時與 selectFaqs 相同；count 為 0 時不送', () => {
    const rows = [row('1', 0.82), row('2', 0.75), row('3', 0.71)];
    expect(selectFaqsForParts([rows], FAQ_SETTINGS)).toEqual(selectFaqs(rows, FAQ_SETTINGS));
    expect(selectFaqsForParts([rows, rows], { ...FAQ_SETTINGS, count: 0 })).toEqual([]);
  });
});

describe('truncateAnswer / formatFaq', () => {
  it('超過字數時截斷並標示', () => {
    expect(truncateAnswer('一二三四五', 3)).toBe('一二三…（以下省略）');
    expect(truncateAnswer('一二三', 3)).toBe('一二三');
  });

  it('prompt 格式包含代號、更新日期、問題與答案', () => {
    const [faq] = selectFaqs([row('7270', 0.8)], FAQ_SETTINGS);
    expect(formatFaq(faq, 800)).toBe('[勞動部問答 A]（更新日期 2026-04-15）\n問題：問題 7270\n答案：答案 7270');
  });
});

describe('findFaqCitations', () => {
  it('找出「勞動部問答 A」並檢查代號是不是這一輪送進去的', () => {
    const answer = '收據也可以（勞動部問答 A）。另外（勞動部問答C）。';
    expect(findFaqCitations(answer, new Set(['A', 'B']))).toEqual([
      { start: 6, end: 13, text: '勞動部問答 A', label: 'A', verified: true },
      { start: 18, end: 24, text: '勞動部問答C', label: 'C', verified: false },
    ]);
  });
});

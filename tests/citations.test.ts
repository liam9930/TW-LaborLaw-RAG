import { describe, expect, it } from 'vitest';
import { citationAccuracy, findCitations, segmentAnswer } from '@/lib/citations';
import { findFaqCitations } from '@/lib/faq';

const retrieved = new Set(['勞動基準法:32', '勞動基準法:24', '勞工請假規則:9-1']);

const summarize = (answer: string) => findCitations(answer, retrieved).map(({ text, key, verified }) => ({ text, key, verified }));

describe('findCitations', () => {
  it('簡稱對應到全名，在檢索結果裡的條號通過檢查', () => {
    expect(summarize('延長工時要經過同意（勞基法第 32 條）。')).toEqual([{ text: '勞基法第 32 條', key: '勞動基準法:32', verified: true }]);
  });

  it('全名、沒有空格、X-1 條號都能解析', () => {
    expect(summarize('（勞動基準法第32條）（勞工請假規則第 9-1 條）')).toEqual([
      { text: '勞動基準法第32條', key: '勞動基準法:32', verified: true },
      { text: '勞工請假規則第 9-1 條', key: '勞工請假規則:9-1', verified: true },
    ]);
  });

  it('「第 9 條之 1」與中文數字也能解析', () => {
    expect(summarize('（勞工請假規則第 9 條之 1）（勞基法第三十二條）').map((c) => c.key)).toEqual(['勞工請假規則:9-1', '勞動基準法:32']);
  });

  it('不在檢索結果裡的條號標為無法驗證', () => {
    expect(summarize('資遣費另有規定（勞基法第 17 條）。')).toEqual([{ text: '勞基法第 17 條', key: '勞動基準法:17', verified: false }]);
  });

  it('「、」或項款之後的條號沿用前一個法規', () => {
    expect(summarize('（勞基法第 32 條第 1 項、第 24 條）').map((c) => c.key)).toEqual(['勞動基準法:32', '勞動基準法:24']);
    expect(summarize('（勞基法第 32 條及第 24 條）').map((c) => c.key)).toEqual(['勞動基準法:32', '勞動基準法:24']);
  });

  it('隔了其他文字的條號不沿用法規，也就無法驗證', () => {
    expect(summarize('（勞基法第 32 條）。另外第 24 條也要看')).toEqual([
      { text: '勞基法第 32 條', key: '勞動基準法:32', verified: true },
      { text: '第 24 條', key: null, verified: false },
    ]);
  });

  it('較長的法規名稱優先：「勞基法施行細則」不會被當成勞基法；簡稱與舊名都能解析', () => {
    const keys = new Set(['勞動基準法施行細則:24-1', '勞工職業災害保險及保護法:42', '性別平等工作法:15']);
    expect(findCitations('（勞基法施行細則第 24-1 條）（災保法第 42 條）（性平法第 15 條）（性別工作平等法第 15 條）', keys).map((c) => [c.key, c.verified])).toEqual([
      ['勞動基準法施行細則:24-1', true],
      ['勞工職業災害保險及保護法:42', true],
      ['性別平等工作法:15', true],
      ['性別平等工作法:15', true],
    ]);
  });

  it('沒有收錄的法規不會被當成條號的法規名稱', () => {
    expect(summarize('（民法第 32 條）')).toEqual([{ text: '第 32 條', key: null, verified: false }]);
  });

  it('記錄位置，可以直接切出原文', () => {
    const answer = '要同意（勞基法第 32 條）。';
    const [citation] = findCitations(answer, retrieved);
    expect(answer.slice(citation.start, citation.end)).toBe('勞基法第 32 條');
  });

  it('沒有條號時回傳空陣列', () => {
    expect(findCitations('依現有條文查不到', retrieved)).toEqual([]);
  });
});

describe('segmentAnswer', () => {
  it('切成文字與條號標註，接起來等於原文', () => {
    const answer = '要同意（勞基法第 32 條），工資照算（勞基法第 24 條）。';
    const segments = segmentAnswer(answer, findCitations(answer, retrieved));
    expect(segments.map((s) => s.type)).toEqual(['text', 'citation', 'text', 'citation', 'text']);
    expect(segments.map((s) => (s.type === 'text' ? s.text : s.citation.text)).join('')).toBe(answer);
  });

  it('沒有條號時只有一段文字', () => {
    expect(segmentAnswer('查不到', [])).toEqual([{ type: 'text', text: '查不到' }]);
  });
});

describe('citationAccuracy', () => {
  it('通過檢查的比例', () => {
    expect(citationAccuracy(findCitations('（勞基法第 32 條）（勞基法第 17 條）', retrieved))).toBe(0.5);
  });

  it('沒有條號時回傳 null', () => {
    expect(citationAccuracy([])).toBeNull();
  });
});

describe('segmentAnswer 勞動部問答', () => {
  it('條號與問答標註依位置排列', () => {
    const answer = '可以要求證明（勞工請假規則第 10 條）。收據也可以（勞動部問答 A）。';
    const segments = segmentAnswer(answer, findCitations(answer, new Set(['勞工請假規則:10'])), findFaqCitations(answer, new Set(['A'])));
    expect(segments.map((segment) => segment.type)).toEqual(['text', 'citation', 'text', 'faq', 'text']);
  });
});

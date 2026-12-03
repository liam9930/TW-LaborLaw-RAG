import { describe, expect, it } from 'vitest';
import { hitAt, recallAt, reciprocalRank, summarizeRetrieval } from '@/lib/retrieval-metrics';

const sample = (expected: string[], retrieved: string[]) => ({ expected, retrieved });

describe('recallAt', () => {
  it('前 k 名中預期條號的比例', () => {
    const s = sample(['a', 'b'], ['x', 'a', 'y', 'z', 'w', 'b']);
    expect(recallAt(s, 5)).toBe(0.5);
    expect(recallAt(s, 8)).toBe(1);
  });

  it('沒有預期條號時丟出錯誤', () => {
    expect(() => recallAt(sample([], ['a']), 5)).toThrow();
  });
});

describe('hitAt', () => {
  it('前 k 名至少一條預期條號得 1', () => {
    const s = sample(['a', 'b'], ['x', 'y', 'z', 'w', 'v', 'b']);
    expect(hitAt(s, 5)).toBe(0);
    expect(hitAt(s, 8)).toBe(1);
    expect(hitAt(sample(['a', 'b', 'c'], ['a']), 5)).toBe(1);
  });

  it('沒有預期條號時丟出錯誤', () => {
    expect(() => hitAt(sample([], ['a']), 5)).toThrow();
  });
});

describe('reciprocalRank', () => {
  it('第一個正確條文排第 r 名得 1/r', () => {
    expect(reciprocalRank(sample(['b', 'c'], ['a', 'c', 'b']))).toBe(1 / 2);
    expect(reciprocalRank(sample(['a'], ['a']))).toBe(1);
  });

  it('沒出現得 0', () => {
    expect(reciprocalRank(sample(['a'], ['b']))).toBe(0);
  });
});

describe('summarizeRetrieval', () => {
  it('應答題算 recall 與 MRR，查不到的題目算誤回傳比例', () => {
    expect(summarizeRetrieval([sample(['a'], ['a']), sample(['b'], ['x', 'b']), sample([], []), sample([], ['x'])])).toEqual({
      answerableCount: 2,
      unanswerableCount: 2,
      recallAt5: 1,
      recallAt8: 1,
      hitAt5: 1,
      hitAt8: 1,
      mrr: 0.75,
      unanswerableRetrievedRate: 0.5,
    });
  });

  it('沒有題目時為 null', () => {
    expect(summarizeRetrieval([])).toEqual({ answerableCount: 0, unanswerableCount: 0, recallAt5: null, recallAt8: null, hitAt5: null, hitAt8: null, mrr: null, unanswerableRetrievedRate: null });
  });
});

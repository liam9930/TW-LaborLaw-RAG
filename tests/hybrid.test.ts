import { describe, expect, it } from 'vitest';
import type { RetrievedArticle } from '@/lib/chat-types';
import { combineResults, type KeywordResult, type RetrievalSettings } from '@/lib/hybrid';
import { extractArticleRefs } from '@/lib/query-refs';
import { reciprocalRankFusion } from '@/lib/rrf';

describe('reciprocalRankFusion', () => {
  it('依 Σ 1/(k+rank) 排序，兩路都有的排前面', () => {
    const fused = reciprocalRankFusion(
      [
        ['a', 'b', 'c'],
        ['c', 'a'],
      ],
      60,
    );
    expect(fused.map((item) => item.key)).toEqual(['a', 'c', 'b']);
    expect(fused[0].score).toBeCloseTo(1 / 61 + 1 / 62);
  });

  it('分數相同時依最早出現的位置排序', () => {
    expect(reciprocalRankFusion([['a'], ['b']], 60).map((item) => item.key)).toEqual(['a', 'b']);
  });

  it('同一清單內重複的 key 只算第一次', () => {
    expect(reciprocalRankFusion([['a', 'a']], 0)).toEqual([{ key: 'a', score: 1 }]);
  });

  it('空清單得到空結果；k 為負數時丟出錯誤', () => {
    expect(reciprocalRankFusion([[], []], 60)).toEqual([]);
    expect(() => reciprocalRankFusion([['a']], -1)).toThrow('RRF 的 k');
  });
});

describe('extractArticleRefs', () => {
  const simplify = (question: string) => extractArticleRefs(question).map((ref) => `${ref.law?.name ?? '*'}:${ref.articleNo}`);

  it('問題中的條號', () => {
    expect(simplify('勞基法第 38 條特休沒休完怎麼辦')).toEqual(['勞動基準法:38']);
    expect(simplify('勞工請假規則第 9-1 條在講什麼')).toEqual(['勞工請假規則:9-1']);
  });

  it('只有條號的輸入', () => {
    expect(simplify('勞基法 24')).toEqual(['勞動基準法:24']);
    expect(simplify('第三十二條之一')).toEqual(['*:32-1']);
  });

  it('多個條號、重複的只留一次', () => {
    expect(simplify('第 32 條和第 24 條，還有第 32 條')).toEqual(['*:32', '*:24']);
  });

  it('沒有條號時回傳空陣列', () => {
    expect(simplify('特休有幾天')).toEqual([]);
  });
});

const article = (articleNo: string, similarity: number | null = null): RetrievedArticle => ({
  lawName: '勞動基準法',
  lawCode: 'N0030001',
  articleNo,
  chapter: null,
  content: `第 ${articleNo} 條本文`,
  sourceUrl: `https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0030001&flno=${articleNo}`,
  similarity,
});
const keyword = (articleNo: string, keywordScore: number): KeywordResult => ({ ...article(articleNo), keywordScore });

const settings: RetrievalSettings = { useExact: true, useKeyword: true, candidateCount: 8, limit: 5, rrfK: 60, minSimilarity: 0.6, minKeywordScore: 0.3 };
const keys = (articles: readonly RetrievedArticle[]) => articles.map((a) => a.articleNo);

describe('combineResults', () => {
  const sources = {
    exact: [article('42')],
    vector: [article('32', 0.75), article('24', 0.7), article('5', 0.5)],
    keyword: [keyword('24', 0.6), keyword('39', 0.4), keyword('1', 0.1)],
  };

  it('條號精確比對排最前面，其餘依 RRF 合併，低於門檻的去掉', () => {
    expect(keys(combineResults(sources, settings))).toEqual(['42', '24', '32', '39']);
  });

  it('同一條出現在多路時保留向量的相似度，且不帶關鍵字分數', () => {
    const result = combineResults(sources, settings).find((a) => a.articleNo === '24');
    expect(result).toEqual(article('24', 0.7));
  });

  it('精確比對的條文也在其他路時不重複', () => {
    expect(keys(combineResults({ ...sources, exact: [article('32')] }, settings))).toEqual(['32', '24', '39']);
  });

  it('關閉精確比對與關鍵字時等於純向量', () => {
    expect(keys(combineResults(sources, { ...settings, useExact: false, useKeyword: false }))).toEqual(['32', '24']);
  });

  it('依 limit 截斷', () => {
    expect(keys(combineResults(sources, { ...settings, limit: 2 }))).toEqual(['42', '24']);
  });

  it('全部低於門檻時回傳空陣列（查不到）', () => {
    expect(combineResults({ exact: [], vector: [article('5', 0.5)], keyword: [keyword('1', 0.1)] }, settings)).toEqual([]);
  });
});

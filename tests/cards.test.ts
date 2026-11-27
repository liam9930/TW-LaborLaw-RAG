import { describe, expect, it } from 'vitest';
import officialLinksJson from '@/data/official-links.json';
import { arrangeCards, cardId, summarizeContent } from '@/lib/cards';
import type { RetrievedArticle } from '@/lib/chat-types';
import { findCitations } from '@/lib/citations';
import { linksFor, linksForKeys, parseOfficialLinks } from '@/lib/official-links';

const article = (lawName: string, articleNo: string): RetrievedArticle => ({
  lawName,
  lawCode: lawName === '勞動基準法' ? 'N0030001' : 'N0030006',
  articleNo,
  chapter: null,
  content: `${articleNo} 本文`,
  sourceUrl: 'https://law.moj.gov.tw/',
  similarity: 0.7,
});

describe('arrangeCards', () => {
  const articles = [article('勞動基準法', '32'), article('勞動基準法', '24'), article('勞動基準法', '42')];
  const keys = new Set(['勞動基準法:32', '勞動基準法:24', '勞動基準法:42']);

  it('引用到的條文依第一次引用的順序，其餘放在後面', () => {
    const citations = findCitations('要同意（勞基法第 42 條），加給工資（勞基法第 24 條）（勞基法第 42 條）。', keys);
    const { cited, others } = arrangeCards(articles, citations);
    expect(cited.map((a) => a.articleNo)).toEqual(['42', '24']);
    expect(others.map((a) => a.articleNo)).toEqual(['32']);
  });

  it('無法驗證的條號不產生卡片', () => {
    const citations = findCitations('另見（勞基法第 17 條）。', keys);
    expect(arrangeCards(articles, citations).cited).toEqual([]);
  });
});

describe('summarizeContent', () => {
  it('短文不截斷，換行變空白', () => {
    expect(summarizeContent('第一項\n第二項', 90)).toBe('第一項 第二項');
  });

  it('超過長度截斷並加上…', () => {
    expect(summarizeContent('一二三四五六', 3)).toBe('一二三…');
  });
});

describe('cardId', () => {
  it('只用安全字元', () => {
    expect(cardId('msg 1', 'N0030001', '9-1')).toBe('card-msg_1-N0030001-9-1');
  });
});

describe('parseOfficialLinks', () => {
  const link = { title: 'Q&A', url: 'https://www.mol.gov.tw/1607/post', checkedAt: '2026-11-25' };

  it('專案內的 data/official-links.json 格式正確', () => {
    const table = parseOfficialLinks(officialLinksJson);
    expect(linksFor(table, '勞工請假規則:9-1').length).toBeGreaterThan(0);
  });

  it('略過 $ 開頭的說明欄位，查不到時回傳空陣列', () => {
    const table = parseOfficialLinks({ $comment: '說明', '勞動基準法:38': [link] });
    expect(linksFor(table, '勞動基準法:38')).toEqual([link]);
    expect(linksFor(table, '勞動基準法:39')).toEqual([]);
    expect(linksForKeys(table, ['勞動基準法:38', '勞動基準法:39'])).toEqual({ '勞動基準法:38': [link] });
  });

  it.each([
    [{ 第38條: [link] }, '條號格式不符'],
    [{ '勞動基準法:38': link }, '必須是陣列'],
    [{ '勞動基準法:38': [{ title: 'x' }] }, '缺少'],
    [{ '勞動基準法:38': [{ ...link, url: 'https://example.com/' }] }, '不是勞動部網址'],
    [{ '勞動基準法:38': [{ ...link, checkedAt: '2026/11/25' }] }, 'checkedAt 格式不符'],
  ])('格式不符時丟出錯誤：%j', (raw, message) => {
    expect(() => parseOfficialLinks(raw)).toThrow(message);
  });
});

import { describe, expect, it } from 'vitest';
import { analyzeAnswer } from '@/lib/answer-sources';
import type { RetrievedArticle, RetrievedFaq, WageNotice } from '@/lib/chat-types';

const article = (articleNo: string): RetrievedArticle => ({
  lawName: '勞動基準法',
  lawCode: 'N0030001',
  articleNo,
  chapter: null,
  content: `${articleNo} 本文`,
  sourceUrl: 'https://law.moj.gov.tw/',
  similarity: 0.7,
});
const faq: RetrievedFaq = { label: 'A', id: '7270', subcategory: null, question: '問題', answer: '答案', sourceUrl: 'https://www.mol.gov.tw/1607/x/7270/post', updated: null, similarity: 0.8 };

describe('analyzeAnswer', () => {
  it('只有這一輪的來源能做成卡片，其餘條文放在 others', () => {
    const sources = analyzeAnswer('三日（勞基法第 38 條）。另見（勞基法第 17 條）。', [article('38'), article('39')], [], []);
    expect(sources.cited.map((item) => item.articleNo)).toEqual(['38']);
    expect(sources.others.map((item) => item.articleNo)).toEqual(['39']);
    expect(sources.citations.find((citation) => citation.key === '勞動基準法:17')?.verified).toBe(false);
  });

  it('問答代號經過檢查才算引用，verifiedCount 合計條文與問答', () => {
    const sources = analyzeAnswer('可以補休（勞基法第 38 條）（勞動部問答 A）（勞動部問答 B）。', [article('38')], [faq], []);
    expect(sources.citedFaqs.map((item) => item.label)).toEqual(['A']);
    expect(sources.verifiedCount).toBe(2);
  });

  it('最低工資公告代號經過檢查才做成卡片，也算進 verifiedCount', () => {
    const wage: WageNotice = {
      label: 'A',
      status: 'current',
      name: '最低工資',
      announcedOn: '2025-10-21',
      effectiveOn: '2026-01-01',
      monthly: 29500,
      hourly: 196,
      sourceUrl: 'https://www.mol.gov.tw/1607/28162/28166/28180/99861/28184/29016/',
      checkedAt: '2026-12-08',
    };
    const sources = analyzeAnswer(
      '不得低於最低工資（最低工資法第 5 條）。目前每月 29,500 元（勞動部公告 A）（勞動部公告 B）。',
      [{ ...article('5'), lawName: '最低工資法', lawCode: 'N0030028' }],
      [],
      [],
      [wage],
    );
    expect(sources.citedWages.map((item) => item.label)).toEqual(['A']);
    expect(sources.wageCitations.map((citation) => citation.verified)).toEqual([true, false]);
    expect(sources.verifiedCount).toBe(2);
  });
});

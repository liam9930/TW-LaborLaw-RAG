import { describe, expect, it } from 'vitest';
import { formatAnswerForCopy } from '@/lib/answer-copy';
import type { RetrievedArticle, RetrievedFaq, RetrievedInterp } from '@/lib/chat-types';
import { SITE_URL } from '@/lib/site';

const article: RetrievedArticle = {
  lawName: '勞動基準法',
  lawCode: 'N0030001',
  articleNo: '38',
  chapter: null,
  content: '勞工在同一雇主或事業單位，繼續工作滿一定期間者，應依下列規定給予特別休假…',
  sourceUrl: 'https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0030001&flno=38',
  similarity: 0.8,
};

const faq: RetrievedFaq = { label: 'A', id: '1', subcategory: null, question: '特休怎麼算？', answer: '…', sourceUrl: 'https://www.mol.gov.tw/1607/28690/2282/2284/1', updated: null, similarity: 0.8 };

const interp: RetrievedInterp = {
  label: 'A',
  id: '2',
  docNo: '勞動條 3 字第 1050131594 號',
  issuer: '勞動部',
  issuedOn: '2016-12-30',
  subject: '特別休假疑義',
  body: '…',
  relatedKeys: ['勞動基準法:38'],
  sourceUrl: 'https://laws.mol.gov.tw/FLAW/FLAWDOC03.aspx?id=1',
  similarity: 0.8,
};

describe('formatAnswerForCopy', () => {
  it('問題、回答、依據清單與出處聲明', () => {
    expect(formatAnswerForCopy({ question: ' 特休有幾天？ ', text: '滿一年給七日（勞基法第 38 條）。\n', articles: [article], faqs: [faq], interps: [interp] })).toBe(
      [
        '問：特休有幾天？',
        '滿一年給七日（勞基法第 38 條）。',
        `依據：\n- 勞基法第 38 條：${article.sourceUrl}\n- 勞動部問答 A「特休怎麼算？」：${faq.sourceUrl}\n- 勞動部函釋 A「特別休假疑義」（勞動條 3 字第 1050131594 號）：${interp.sourceUrl}`,
        `以上整理自小鵲勞動法規問答（${SITE_URL}），依台灣現行法條本文、勞動部常見問答、部分勞動部函釋與勞動部最低工資公告，非法律意見。`,
      ].join('\n\n'),
    );
  });

  it('沒有引用來源時不列依據', () => {
    const copied = formatAnswerForCopy({ question: 'Q', text: '依現有條文查不到。', articles: [], faqs: [], interps: [] });
    expect(copied).not.toContain('依據：');
    expect(copied).toContain('非法律意見');
  });

  it('引用最低工資公告時，依據清單寫出生效日與金額', () => {
    const wage = {
      label: 'A',
      status: 'current' as const,
      name: '最低工資' as const,
      announcedOn: '2025-10-21',
      effectiveOn: '2026-01-01',
      monthly: 29500,
      hourly: 196,
      sourceUrl: 'https://www.mol.gov.tw/1607/28162/28166/28180/99861/28184/29016/',
      checkedAt: '2026-12-08',
    };
    expect(formatAnswerForCopy({ question: 'Q', text: 'A', articles: [], faqs: [], interps: [], wages: [wage] })).toContain(
      `- 勞動部公告 A「2026-01-01 起，每月最低工資 29,500 元，每小時最低工資 196 元」：${wage.sourceUrl}`,
    );
  });
});

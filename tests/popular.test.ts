import { describe, expect, it } from 'vitest';
import popularAnswersJson from '@/data/popular-answers.json';
import { CANDIDATE_MODELS } from '@/lib/llm';
import type { WageNotice } from '@/lib/chat-types';
import { findPopularAnswer, findPopularBySlug, isPopularCurrent, parsePopularAnswers, POPULAR_MODEL_OVERRIDES, POPULAR_QUESTIONS, POPULAR_SLUGS, popularDescription, popularSlug } from '@/lib/popular';
import { RETIRED_POPULAR_SLUGS } from '@/lib/popular-retired';

const article = { lawName: '勞動基準法', lawCode: 'N0030001', articleNo: '38', chapter: null, content: '特別休假…', sourceUrl: 'https://law.moj.gov.tw/', similarity: 0.8 };
const faq = { label: 'A', id: '7270', subcategory: '工資', question: '問題', answer: '答案', sourceUrl: 'https://www.mol.gov.tw/1607/x/7270/post', updated: '2026-04-15', similarity: 0.8 };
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
const answer = {
  question: '特休有幾天？',
  answer: '三日（勞基法第 38 條）。',
  articles: [article],
  faqs: [],
  interps: [],
  wages: [],
  model: 'gemini-3.5-flash-lite',
  generatedAt: '2026-11-27T00:00:00.000Z',
};

describe('parsePopularAnswers', () => {
  it('專案內的 data/popular-answers.json 格式正確，且每題都在熱門問題清單裡', () => {
    const answers = parsePopularAnswers(popularAnswersJson);
    expect(answers.every((item) => POPULAR_QUESTIONS.includes(item.question))).toBe(true);
  });

  it('接受直接回覆（model 為 null）', () => {
    expect(parsePopularAnswers([{ ...answer, model: null }])[0].model).toBeNull();
  });

  it('接受勞動部問答；第 9 步之前產生、沒有 faqs 的回答當作空陣列', () => {
    expect(parsePopularAnswers([{ ...answer, faqs: [faq] }])[0].faqs).toEqual([faq]);
    const legacy: Record<string, unknown> = { ...answer };
    delete legacy.faqs;
    expect(parsePopularAnswers([legacy])[0].faqs).toEqual([]);
  });

  it('接受最低工資公告；第 14 步之前產生、沒有 wages 的回答當作空陣列', () => {
    expect(parsePopularAnswers([{ ...answer, wages: [wage] }])[0].wages).toEqual([wage]);
    const legacy: Record<string, unknown> = { ...answer };
    delete legacy.wages;
    expect(parsePopularAnswers([legacy])[0].wages).toEqual([]);
  });

  it.each([
    [{}, '必須是陣列'],
    [[{ question: 'x' }], '缺少'],
    [[{ ...answer, articles: [{ lawName: '勞動基準法' }] }], 'articles 格式不符'],
    [[{ ...answer, model: 1 }], 'model 格式不符'],
    [[{ ...answer, faqs: [{ ...faq, sourceUrl: 'https://example.com/' }] }], 'faqs 格式不符'],
    [[{ ...answer, interps: [{ label: 'A', sourceUrl: 'https://laws.mol.gov.tw/' }] }], 'interps 格式不符'],
    [[{ ...answer, wages: [{ ...wage, sourceUrl: 'https://example.com/' }] }], 'wages 格式不符'],
  ])('格式不符時丟出錯誤：%j', (raw, message) => {
    expect(() => parsePopularAnswers(raw)).toThrow(message);
  });
});

describe('findPopularAnswer', () => {
  it('問題完全相同（忽略前後空白）才算', () => {
    expect(findPopularAnswer([answer], '  特休有幾天？ ')).toBe(answer);
    expect(findPopularAnswer([answer], '特休有幾天')).toBeUndefined();
  });
});

describe('isPopularCurrent', () => {
  it('沒帶公告的回答永遠可以用', () => {
    expect(isPopularCurrent({ wages: [] }, [wage])).toBe(true);
  });

  it('帶了公告的回答，要和今天的公告相同才用；過了生效日或加了新公告就改成即時回答', () => {
    const upcoming: WageNotice = { ...wage, label: 'B', status: 'upcoming', effectiveOn: '2027-01-01', monthly: 30900, hourly: 205 };
    expect(isPopularCurrent({ wages: [wage, upcoming] }, [wage, upcoming])).toBe(true);
    expect(isPopularCurrent({ wages: [wage, upcoming] }, [{ ...upcoming, label: 'A', status: 'current' }])).toBe(false);
    expect(isPopularCurrent({ wages: [wage] }, [wage, upcoming])).toBe(false);
  });
});

describe('POPULAR_MODEL_OVERRIDES', () => {
  it('只列熱門問題清單裡的題目，模型是候選模型之一', () => {
    for (const [question, model] of Object.entries(POPULAR_MODEL_OVERRIDES)) {
      expect(POPULAR_QUESTIONS).toContain(question);
      expect(CANDIDATE_MODELS).toContain(model);
    }
  });

  it('預先產生的回答與指定的模型一致', () => {
    for (const answer of parsePopularAnswers(popularAnswersJson)) {
      const override = POPULAR_MODEL_OVERRIDES[answer.question];
      if (override && answer.model !== null) expect(answer.model).toBe(override);
    }
  });
});

describe('熱門問題代稱', () => {
  it('每一題都有代稱，代稱不重複、只用小寫英文數字與連字號', () => {
    const slugs = POPULAR_QUESTIONS.map((question) => popularSlug(question));
    expect(slugs.every((slug) => slug !== undefined && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))).toBe(true);
    expect(new Set(slugs).size).toBe(POPULAR_QUESTIONS.length);
    expect(Object.keys(POPULAR_SLUGS).sort()).toEqual([...POPULAR_QUESTIONS].sort());
  });

  it('專案內每個代稱都找得到預先產生的回答（靜態頁不會缺頁）', () => {
    const answers = parsePopularAnswers(popularAnswersJson);
    for (const slug of Object.values(POPULAR_SLUGS)) expect(findPopularBySlug(answers, slug)).toBeDefined();
  });

  it('移除的題目代稱不再使用，也不和現有代稱重複', () => {
    for (const slug of RETIRED_POPULAR_SLUGS) expect(Object.values(POPULAR_SLUGS)).not.toContain(slug);
  });

  it('依代稱找到對應題目；未知代稱回傳 undefined', () => {
    expect(findPopularBySlug([answer], 'annual-leave')?.question).toBe('特休有幾天？');
    expect(findPopularBySlug([answer], 'unknown')).toBeUndefined();
    expect(findPopularBySlug([answer], 'overtime-pay')).toBeUndefined();
  });
});

describe('popularDescription', () => {
  it('去掉條號與問答、函釋標註，空白合併', () => {
    expect(popularDescription('有三日（勞基法第 38 條）。可以補休（勞動部問答 A）（勞動部函釋 B）。\n\n其餘（勞基法第 32-1 條）')).toBe('有三日。可以補休。 其餘');
    expect(popularDescription('每月 29,500 元（勞動部公告 A）。')).toBe('每月 29,500 元。');
  });

  it('超過長度截斷並加上…', () => {
    expect(popularDescription('一二三四五六', 4)).toBe('一二三四…');
  });
});

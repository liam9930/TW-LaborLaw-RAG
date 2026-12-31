import { describe, expect, it } from 'vitest';
import type { RetrievedArticle, RetrievedFaq, RetrievedInterp } from '@/lib/chat-types';
import {
  answerCacheKey,
  clientIp,
  dailyLlmLimit,
  DEFAULT_DAILY_LLM_LIMIT,
  hashIp,
  isSpendingCapError,
  rateLimitReply,
  shouldUseAnswerCache,
  SPENDING_CAP_REPLY,
  type AnswerCacheSources,
} from '@/lib/cost-guard';

const article = (articleNo: string, content = `第 ${articleNo} 條內容`): RetrievedArticle => ({
  lawName: '勞動基準法',
  lawCode: 'N0030001',
  articleNo,
  chapter: null,
  content,
  sourceUrl: `https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0030001&flno=${articleNo}`,
  similarity: 0.8,
});

const faq: RetrievedFaq = {
  label: 'A',
  id: '7270',
  subcategory: null,
  question: '特休怎麼算？',
  answer: '依勞基法第 38 條…',
  sourceUrl: 'https://www.mol.gov.tw/1607/28162/28166/28180/28182/28184/7270/',
  updated: null,
  similarity: 0.7,
};

const interp: RetrievedInterp = {
  label: 'A',
  id: '1',
  docNo: '勞動條2字第1050131185號',
  issuer: '勞動部',
  issuedOn: '2016-12-01',
  subject: '特別休假',
  body: '函釋內容',
  relatedKeys: ['勞動基準法:38'],
  sourceUrl: 'https://laws.mol.gov.tw/FLAW/FLAWDOC01.aspx?id=1',
  similarity: 0.7,
};

const base: AnswerCacheSources = { model: 'gemini-3.8-flash', system: 'system prompt', articles: [article('38'), article('39')], faqs: [faq], interps: [interp] };

describe('answerCacheKey', () => {
  it('來源完全相同時鍵相同', () => {
    expect(answerCacheKey(base)).toBe(answerCacheKey({ ...base, articles: [article('38'), article('39')] }));
  });

  it('條文順序、內容（修法）、模型、system prompt、問答或函釋不同時鍵不同', () => {
    const key = answerCacheKey(base);
    expect(answerCacheKey({ ...base, articles: [article('39'), article('38')] })).not.toBe(key);
    expect(answerCacheKey({ ...base, articles: [article('38', '修正後內容'), article('39')] })).not.toBe(key);
    expect(answerCacheKey({ ...base, model: 'gemini-3.5-flash-lite' })).not.toBe(key);
    expect(answerCacheKey({ ...base, system: 'system prompt v2' })).not.toBe(key);
    expect(answerCacheKey({ ...base, faqs: [] })).not.toBe(key);
    expect(answerCacheKey({ ...base, interps: [{ ...interp, label: 'B' }] })).not.toBe(key);
  });

  it('最低工資公告不同（跨過生效日、金額或代號改變）時鍵不同', () => {
    const wage = {
      label: 'A',
      status: 'upcoming' as const,
      name: '最低工資' as const,
      announcedOn: '2026-10-16',
      effectiveOn: '2027-01-01',
      monthly: 30900,
      hourly: 205,
      sourceUrl: 'https://www.mol.gov.tw/1607/28162/28166/28180/99861/28184/29016/',
      checkedAt: '2026-12-08',
    };
    const key = answerCacheKey({ ...base, wages: [wage] });
    expect(key).not.toBe(answerCacheKey(base));
    expect(answerCacheKey({ ...base, wages: [{ ...wage, status: 'current' }] })).not.toBe(key);
    expect(answerCacheKey({ ...base, wages: [{ ...wage, monthly: 31000 }] })).not.toBe(key);
    expect(answerCacheKey({ ...base, wages: [] })).toBe(answerCacheKey(base));
  });

  it('不受檢索分數影響', () => {
    expect(answerCacheKey({ ...base, articles: [{ ...article('38'), similarity: 0.5 }, article('39')] })).toBe(answerCacheKey(base));
  });
});

describe('shouldUseAnswerCache', () => {
  it('只用在對話第一題的短問題', () => {
    expect(shouldUseAnswerCache('特休有幾天', 0)).toBe(true);
    expect(shouldUseAnswerCache('特休有幾天', 2)).toBe(false);
    expect(shouldUseAnswerCache('我在公司做了三年，'.repeat(20), 0)).toBe(false);
  });
});

describe('clientIp', () => {
  it('取 x-forwarded-for 的第一個', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.5, 10.0.0.1' }))).toBe('203.0.113.5');
  });

  it('沒有 x-forwarded-for 時用 x-real-ip，都沒有回 null', () => {
    expect(clientIp(new Headers({ 'x-real-ip': '198.51.100.7' }))).toBe('198.51.100.7');
    expect(clientIp(new Headers())).toBeNull();
  });
});

describe('hashIp', () => {
  it('不含原始 IP，同一組輸入結果固定，換金鑰就不同', () => {
    const hashed = hashIp('203.0.113.5', 'secret');
    expect(hashed).not.toContain('203.0.113.5');
    expect(hashed).toMatch(/^[0-9a-f]{64}$/);
    expect(hashIp('203.0.113.5', 'secret')).toBe(hashed);
    expect(hashIp('203.0.113.5', 'other')).not.toBe(hashed);
  });
});

describe('dailyLlmLimit', () => {
  it('讀環境變數，格式不對用預設值', () => {
    expect(dailyLlmLimit('100')).toBe(100);
    expect(dailyLlmLimit('0')).toBe(0);
    expect(dailyLlmLimit(undefined)).toBe(DEFAULT_DAILY_LLM_LIMIT);
    expect(dailyLlmLimit('')).toBe(DEFAULT_DAILY_LLM_LIMIT);
    expect(dailyLlmLimit('abc')).toBe(DEFAULT_DAILY_LLM_LIMIT);
    expect(dailyLlmLimit('-5')).toBe(DEFAULT_DAILY_LLM_LIMIT);
    expect(dailyLlmLimit('1.5')).toBe(DEFAULT_DAILY_LLM_LIMIT);
  });
});

describe('rateLimitReply', () => {
  it('每分鐘與每天的上限回不同訊息', () => {
    expect(rateLimitReply('minute')).toContain('一分鐘');
    expect(rateLimitReply('day')).toContain('明天');
  });
});

describe('isSpendingCapError', () => {
  const capMessage = 'Your project has exceeded its monthly spending cap. Please go to AI Studio to manage your project spend cap.';

  it('API 錯誤的訊息提到花費上限', () => {
    expect(isSpendingCapError(new Error(capMessage))).toBe(true);
    expect(isSpendingCapError(new Error('Your project is temporarily rate-limited to prevent exceeding its monthly spending cap.'))).toBe(true);
  });

  it('重試後失敗：原本的錯誤包在 lastError、errors 裡', () => {
    const apiError = Object.assign(new Error('Too Many Requests'), { responseBody: JSON.stringify({ error: { message: capMessage } }) });
    const retryError = Object.assign(new Error('Failed after 3 attempts.'), { lastError: apiError, errors: [apiError, apiError, apiError] });
    expect(isSpendingCapError(retryError)).toBe(true);
    expect(isSpendingCapError(Object.assign(new Error('wrapped'), { cause: new Error(capMessage) }))).toBe(true);
  });

  it('一般的速率限制、其他錯誤不算', () => {
    expect(isSpendingCapError(new Error('Resource has been exhausted (e.g. check quota).'))).toBe(false);
    expect(isSpendingCapError(new Error('The model is overloaded. Please try again later.'))).toBe(false);
    expect(isSpendingCapError(null)).toBe(false);
    expect(isSpendingCapError('timeout')).toBe(false);
  });

  it('回覆和每日額度用完一樣，引導使用者看條文、改用條號查詢', () => {
    expect(SPENDING_CAP_REPLY).toContain('檢索到的相關條文');
    expect(SPENDING_CAP_REPLY).toContain('條號查詢');
  });
});

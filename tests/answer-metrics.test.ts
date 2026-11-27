import { describe, expect, it } from 'vitest';
import { scoreAnswer, summarizeAnswers, type AnswerSample } from '@/lib/answer-metrics';

const answered: AnswerSample = {
  question: '特休有幾天',
  expected: ['勞動基準法:38'],
  retrievedKeys: ['勞動基準法:38', '勞動基準法:39'],
  answer: '滿半年有 3 天（勞基法第 38 條）。工資照給（勞基法第 39 條），另見（勞基法第 99 條）。',
};
const refused: AnswerSample = { question: '勞保老年給付', expected: [], retrievedKeys: [], answer: '依現有條文查不到相關規定。' };
const shouldRefuse: AnswerSample = { question: '函釋', expected: [], retrievedKeys: ['勞動基準法:24'], answer: '加班費要加給（勞基法第 24 條）。' };
const wrongRefusal: AnswerSample = { question: '婚假', expected: ['勞工請假規則:2'], retrievedKeys: ['勞工請假規則:2'], answer: '依現有條文查不到' };

describe('scoreAnswer', () => {
  it('計算條號數、通過檢查數、是否引用預期條號', () => {
    expect(scoreAnswer(answered)).toEqual({ citationCount: 3, verifiedCitationCount: 2, refused: false, citedExpected: true });
  });

  it('判斷是否拒答', () => {
    expect(scoreAnswer(refused).refused).toBe(true);
  });
});

describe('summarizeAnswers', () => {
  it('彙總引用正確率、拒答正確率、誤拒率', () => {
    expect(summarizeAnswers([answered, refused, shouldRefuse, wrongRefusal])).toEqual({
      questionCount: 4,
      citationAccuracy: 3 / 4,
      refusalAccuracy: 1 / 2,
      falseRefusalRate: 1 / 2,
      expectedCitationRate: 1 / 2,
    });
  });

  it('沒有對應題目時比例為 null', () => {
    expect(summarizeAnswers([refused])).toEqual({ questionCount: 1, citationAccuracy: null, refusalAccuracy: 1, falseRefusalRate: null, expectedCitationRate: null });
  });
});

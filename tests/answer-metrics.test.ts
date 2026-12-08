import { describe, expect, it } from 'vitest';
import { scoreAnswer, scoreFormat, summarizeAnswers, summarizeFormat, type AnswerSample } from '@/lib/answer-metrics';
import { NOT_FOUND_REPLY } from '@/lib/prompt';

const answered: AnswerSample = {
  question: '特休有幾天',
  expected: ['勞動基準法:38'],
  retrievedKeys: ['勞動基準法:38', '勞動基準法:39'],
  answer: '滿半年有 3 天（勞基法第 38 條）。工資照給（勞基法第 39 條），另見（勞基法第 99 條）。',
};
const refused: AnswerSample = { question: '勞保老年給付', expected: [], retrievedKeys: [], answer: '依現有條文查不到相關規定。' };
const shouldRefuse: AnswerSample = { question: '函釋', expected: [], retrievedKeys: ['勞動基準法:24'], answer: '加班費要加給（勞基法第 24 條）。' };
const wrongRefusal: AnswerSample = { question: '婚假', expected: ['勞工請假規則:2'], retrievedKeys: ['勞工請假規則:2'], answer: '依現有條文查不到' };
const partial: AnswerSample = { question: '例假', expected: ['勞動基準法:36'], retrievedKeys: ['勞動基準法:36'], answer: '七日中一日例假（勞基法第 36 條）。其他差異依現有條文查不到。' };

describe('scoreAnswer', () => {
  it('計算條號數、通過檢查數、是否引用預期條號', () => {
    expect(scoreAnswer(answered)).toEqual({
      citationCount: 3,
      verifiedCitationCount: 2,
      refused: false,
      partlyRefused: false,
      citedExpected: true,
      faqCitationCount: 0,
      verifiedFaqCitationCount: 0,
      interpCitationCount: 0,
      verifiedInterpCitationCount: 0,
      wageCitationCount: 0,
      verifiedWageCitationCount: 0,
    });
  });

  it('區分整題拒答與部分查不到', () => {
    expect(scoreAnswer(refused)).toMatchObject({ refused: true, partlyRefused: false });
    expect(scoreAnswer(partial)).toMatchObject({ refused: false, partlyRefused: true });
  });

  it('開頭說查不到、接著依條文回答其他部分的，算部分查不到', () => {
    const leadingNotFound: AnswerSample = {
      question: '試用期可以直接辭退嗎',
      expected: ['勞動基準法:11'],
      retrievedKeys: ['勞動基準法:11'],
      answer: '依現有條文查不到關於「試用期」的規定。\n\n不過，雇主非有法定情事之一，不得預告終止契約（勞基法第 11 條）。',
    };
    expect(scoreAnswer(leadingNotFound)).toMatchObject({ refused: false, partlyRefused: true });
  });

  it('查不到後面只有括號標註、沒通過檢查的引用或固定的查不到回覆，仍算整題拒答', () => {
    const base = { question: '特休未休工資算勞退嗎', expected: ['勞動基準法:38'], retrievedKeys: ['勞動基準法:38'] };
    expect(scoreAnswer({ ...base, answer: '依現有條文查不到。（勞基法第 38 條）' })).toMatchObject({ refused: true });
    expect(scoreAnswer({ ...base, answer: '依現有條文查不到。勞退要提繳（勞退條例第 14 條）。' })).toMatchObject({ refused: true });
    expect(scoreAnswer({ ...base, answer: NOT_FOUND_REPLY })).toMatchObject({ refused: true, partlyRefused: false });
  });

  it('後面引用勞動部問答或函釋也算有回答', () => {
    const base = { question: '喪假', expected: ['勞工請假規則:3'], retrievedKeys: [], faqLabels: ['A'], interpLabels: ['A'] };
    expect(scoreAnswer({ ...base, answer: '依現有條文查不到。勞動部說明喪假得分次申請（勞動部問答 A）。' })).toMatchObject({ refused: false });
    expect(scoreAnswer({ ...base, answer: '依現有條文查不到。勞動部函釋認為喪假得分次給假（勞動部函釋 A）。' })).toMatchObject({ refused: false });
  });
});

describe('summarizeAnswers', () => {
  it('彙總引用正確率、拒答正確率、誤拒率', () => {
    expect(summarizeAnswers([answered, refused, shouldRefuse, wrongRefusal, partial])).toEqual({
      questionCount: 5,
      citationAccuracy: 4 / 5,
      refusalAccuracy: 1 / 2,
      falseRefusalRate: 1 / 3,
      partialRefusalRate: 1 / 3,
      expectedCitationRate: 2 / 3,
      faqCitationAccuracy: null,
      faqCitedRate: null,
      interpCitationAccuracy: null,
      interpCitedRate: null,
      wageCitationAccuracy: null,
      wageCitedRate: null,
    });
  });

  it('沒有對應題目時比例為 null', () => {
    expect(summarizeAnswers([refused])).toEqual({
      questionCount: 1,
      citationAccuracy: null,
      refusalAccuracy: 1,
      falseRefusalRate: null,
      partialRefusalRate: null,
      expectedCitationRate: null,
      faqCitationAccuracy: null,
      faqCitedRate: null,
      interpCitationAccuracy: null,
      interpCitedRate: null,
      wageCitationAccuracy: null,
      wageCitedRate: null,
    });
  });
});

describe('勞動部問答標註', () => {
  it('計算問答標註的正確率與引用比例', () => {
    const withFaq: AnswerSample = { ...answered, answer: '收據可以（勞動部問答 A）。另見（勞動部問答 C）。', faqLabels: ['A', 'B'] };
    const sentButUnused: AnswerSample = { ...answered, faqLabels: ['A'] };
    expect(scoreAnswer(withFaq)).toMatchObject({ faqCitationCount: 2, verifiedFaqCitationCount: 1 });
    expect(summarizeAnswers([withFaq, sentButUnused, refused])).toMatchObject({ faqCitationAccuracy: 1 / 2, faqCitedRate: 1 / 2 });
  });
});

describe('勞動部函釋標註', () => {
  it('計算函釋標註的正確率與引用比例，和問答代號分開', () => {
    const withInterp: AnswerSample = { ...answered, answer: '勞動部函釋認為可以（勞動部函釋 A）。另見（勞動部問答 A）。', interpLabels: ['A'] };
    expect(scoreAnswer(withInterp)).toMatchObject({ interpCitationCount: 1, verifiedInterpCitationCount: 1, faqCitationCount: 1, verifiedFaqCitationCount: 0 });
    expect(summarizeAnswers([withInterp, refused])).toMatchObject({ interpCitationAccuracy: 1, interpCitedRate: 1 });
  });
});

describe('勞動部最低工資公告標註', () => {
  it('計算公告標註的正確率與引用比例；有通過檢查的公告標註就不算整題拒答', () => {
    const withWage: AnswerSample = { ...answered, answer: '目前每月 29,500 元（勞動部公告 A）。另見（勞動部公告 C）。', wageLabels: ['A', 'B'] };
    expect(scoreAnswer(withWage)).toMatchObject({ wageCitationCount: 2, verifiedWageCitationCount: 1 });
    expect(summarizeAnswers([withWage, refused])).toMatchObject({ wageCitationAccuracy: 1 / 2, wageCitedRate: 1 });
    const partly: AnswerSample = { ...answered, answer: '依現有條文查不到日薪。不過，目前每月最低工資是 29,500 元（勞動部公告 A）。', wageLabels: ['A'] };
    expect(scoreAnswer(partly).refused).toBe(false);
  });
});

describe('scoreFormat / summarizeFormat', () => {
  const answer =
    '1. 病假和考績掛鉤：\n雇主不得為不利之處分（勞工請假規則第 9-1 條）。\n\n2. 要求附證明：\n雇主得要求證明（勞工請假規則第 10 條）。違反時處罰鍰（勞基法第 79 條）。\n\n要確認的事：\n1. 今年病假是否未超過十日（勞工請假規則第 9-1 條）。';
  const retrieved = ['勞工請假規則:9-1', '勞工請假規則:10', '勞動基準法:79'];

  it('判斷分段、要確認的事、罰則引用', () => {
    expect(scoreFormat(answer, retrieved, ['勞動基準法:79'])).toEqual({ sectioned: true, hasConfirmSection: true, penaltyProvided: true, penaltyCited: true });
    expect(scoreFormat('雇主得要求證明（勞工請假規則第 10 條）。', retrieved, [])).toEqual({ sectioned: false, hasConfirmSection: false, penaltyProvided: false, penaltyCited: false });
  });

  it('罰則比例只算有補罰則的題目', () => {
    const summary = summarizeFormat([scoreFormat(answer, retrieved, ['勞動基準法:79']), scoreFormat('沒有編號（勞工請假規則第 10 條）。', retrieved, [])]);
    expect(summary).toEqual({ count: 2, sectionedRate: 0.5, confirmSectionRate: 0.5, penaltyCitedRate: 1, penaltyProvidedCount: 1 });
  });
});

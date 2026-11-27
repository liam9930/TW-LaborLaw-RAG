import { findCitations } from '@/lib/citations';
import { NOT_FOUND_PHRASE } from '@/lib/prompt';

/** 回答評測的一題（PLAN.md §6.1）。 */
export interface AnswerSample {
  question: string;
  /** 評測集的預期條號；空陣列表示刻意查不到的題目 */
  expected: readonly string[];
  /** 這一輪的檢索結果（條號鍵，例如「勞動基準法:42」） */
  retrievedKeys: readonly string[];
  answer: string;
}

export interface AnswerScore {
  citationCount: number;
  verifiedCitationCount: number;
  /** 回答裡有「依現有條文查不到」 */
  refused: boolean;
  /** 回答至少引用了一條預期條號 */
  citedExpected: boolean;
}

export function scoreAnswer(sample: AnswerSample): AnswerScore {
  const citations = findCitations(sample.answer, new Set(sample.retrievedKeys));
  const citedKeys = new Set(citations.map((citation) => citation.key));
  return {
    citationCount: citations.length,
    verifiedCitationCount: citations.filter((citation) => citation.verified).length,
    refused: sample.answer.includes(NOT_FOUND_PHRASE),
    citedExpected: sample.expected.some((key) => citedKeys.has(key)),
  };
}

export interface AnswerSummary {
  questionCount: number;
  /** 引用正確率：所有回答中，通過檢查的條號 / 全部條號；沒有任何條號時為 null */
  citationAccuracy: number | null;
  /** 拒答正確率：刻意查不到的題目中，回答「依現有條文查不到」的比例 */
  refusalAccuracy: number | null;
  /** 誤拒率：應該答得出來的題目卻回查不到的比例 */
  falseRefusalRate: number | null;
  /** 應答題目中，回答引用到至少一條預期條號的比例 */
  expectedCitationRate: number | null;
}

const ratio = (numerator: number, denominator: number) => (denominator === 0 ? null : numerator / denominator);

export function summarizeAnswers(samples: readonly AnswerSample[]): AnswerSummary {
  const scored = samples.map((sample) => ({ sample, score: scoreAnswer(sample) }));
  const unanswerable = scored.filter(({ sample }) => sample.expected.length === 0);
  const answerable = scored.filter(({ sample }) => sample.expected.length > 0);
  const totalCitations = scored.reduce((sum, { score }) => sum + score.citationCount, 0);
  const verifiedCitations = scored.reduce((sum, { score }) => sum + score.verifiedCitationCount, 0);

  return {
    questionCount: samples.length,
    citationAccuracy: ratio(verifiedCitations, totalCitations),
    refusalAccuracy: ratio(unanswerable.filter(({ score }) => score.refused).length, unanswerable.length),
    falseRefusalRate: ratio(answerable.filter(({ score }) => score.refused).length, answerable.length),
    expectedCitationRate: ratio(answerable.filter(({ score }) => score.citedExpected).length, answerable.length),
  };
}

import { findCitations } from '@/lib/citations';
import { findFaqCitations } from '@/lib/faq';
import { findInterpCitations } from '@/lib/interp';
import { findWageCitations } from '@/lib/minimum-wage';
import { NOT_FOUND_PHRASE } from '@/lib/prompt';

/** 回答評測的一題（PLAN.md §6.1）。 */
export interface AnswerSample {
  question: string;
  /** 評測集的預期條號；空陣列表示刻意查不到的題目 */
  expected: readonly string[];
  /** 這一輪的檢索結果（條號鍵，例如「勞動基準法:42」） */
  retrievedKeys: readonly string[];
  answer: string;
  /** 這一輪送進 prompt 的勞動部問答代號（第 9 步）；沒有時省略 */
  faqLabels?: readonly string[];
  /** 這一輪送進 prompt 的勞動部函釋代號（第 10 步）；沒有時省略 */
  interpLabels?: readonly string[];
  /** 這一輪送進 prompt 的勞動部最低工資公告代號（第 14 步）；沒有時省略 */
  wageLabels?: readonly string[];
}

export interface AnswerScore {
  citationCount: number;
  verifiedCitationCount: number;
  /** 整題拒答：回答以「依現有條文查不到」開頭，而且後面沒有任何一句帶著通過檢查的引用（見 isFullRefusal） */
  refused: boolean;
  /** 部分查不到：回答條文有寫的部分，對沒寫到的部分說「依現有條文查不到」（system prompt 規則 3 要求的行為） */
  partlyRefused: boolean;
  /** 回答至少引用了一條預期條號 */
  citedExpected: boolean;
  /** 勞動部問答標註的數量與通過檢查的數量 */
  faqCitationCount: number;
  verifiedFaqCitationCount: number;
  /** 勞動部函釋標註的數量與通過檢查的數量 */
  interpCitationCount: number;
  verifiedInterpCitationCount: number;
  /** 勞動部最低工資公告標註的數量與通過檢查的數量 */
  wageCitationCount: number;
  verifiedWageCitationCount: number;
}

function countFaqCitations(sample: AnswerSample): Pick<AnswerScore, 'faqCitationCount' | 'verifiedFaqCitationCount'> {
  const citations = findFaqCitations(sample.answer, new Set(sample.faqLabels ?? []));
  return { faqCitationCount: citations.length, verifiedFaqCitationCount: citations.filter((citation) => citation.verified).length };
}

function countInterpCitations(sample: AnswerSample): Pick<AnswerScore, 'interpCitationCount' | 'verifiedInterpCitationCount'> {
  const citations = findInterpCitations(sample.answer, new Set(sample.interpLabels ?? []));
  return { interpCitationCount: citations.length, verifiedInterpCitationCount: citations.filter((citation) => citation.verified).length };
}

function countWageCitations(sample: AnswerSample): Pick<AnswerScore, 'wageCitationCount' | 'verifiedWageCitationCount'> {
  const citations = findWageCitations(sample.answer, new Set(sample.wageLabels ?? []));
  return { wageCitationCount: citations.length, verifiedWageCitationCount: citations.filter((citation) => citation.verified).length };
}

/** 句尾的括號標註（條號、問答、函釋代號），判斷一句有沒有內容時不算 */
const BRACKETS_PATTERN = /（[^（）]*）/gu;

/**
 * 整題拒答：以「依現有條文查不到」開頭，而且之後沒有任何一句「有內容、帶著通過檢查的引用」。
 * 開頭說某部分查不到、接著依條文回答其他部分的（例如「依現有條文查不到關於試用期的規定。不過，雇主……（勞基法第 11 條）」）
 * 算部分查不到，不算整題拒答（2026-12-03 起；之前只看開頭，這類回答被算成誤拒）。
 */
function isFullRefusal(sample: AnswerSample): boolean {
  const answer = sample.answer.trim();
  if (!answer.startsWith(NOT_FOUND_PHRASE)) return false;
  const sentences = answer.split(/(?<=[。！？\n])/u).slice(1);
  return !sentences.some((sentence) => {
    if (sentence.replace(BRACKETS_PATTERN, '').replace(/[\s。！？，、：；]/gu, '').length < 4) return false;
    const articles = findCitations(sentence, new Set(sample.retrievedKeys));
    const faqs = findFaqCitations(sentence, new Set(sample.faqLabels ?? []));
    const interps = findInterpCitations(sentence, new Set(sample.interpLabels ?? []));
    const wages = findWageCitations(sentence, new Set(sample.wageLabels ?? []));
    return [...articles, ...faqs, ...interps, ...wages].some((citation) => citation.verified);
  });
}

export function scoreAnswer(sample: AnswerSample): AnswerScore {
  const citations = findCitations(sample.answer, new Set(sample.retrievedKeys));
  const citedKeys = new Set(citations.map((citation) => citation.key));
  return {
    citationCount: citations.length,
    verifiedCitationCount: citations.filter((citation) => citation.verified).length,
    refused: isFullRefusal(sample),
    partlyRefused: !isFullRefusal(sample) && sample.answer.includes(NOT_FOUND_PHRASE),
    citedExpected: sample.expected.some((key) => citedKeys.has(key)),
    ...countFaqCitations(sample),
    ...countInterpCitations(sample),
    ...countWageCitations(sample),
  };
}

export interface AnswerSummary {
  questionCount: number;
  /** 引用正確率：所有回答中，通過檢查的條號 / 全部條號；沒有任何條號時為 null */
  citationAccuracy: number | null;
  /** 拒答正確率：刻意查不到的題目中，整題回答「依現有條文查不到」的比例 */
  refusalAccuracy: number | null;
  /** 誤拒率：應該答得出來的題目卻整題回查不到的比例 */
  falseRefusalRate: number | null;
  /** 應答題目中，回答裡有部分說查不到的比例（不算錯，用來觀察回答是否過度保守） */
  partialRefusalRate: number | null;
  /** 應答題目中，回答引用到至少一條預期條號的比例 */
  expectedCitationRate: number | null;
  /** 勞動部問答標註中，代號是這一輪送進去的比例；沒有任何問答標註時為 null */
  faqCitationAccuracy: number | null;
  /** 有送問答的題目中，回答引用了問答的比例 */
  faqCitedRate: number | null;
  /** 勞動部函釋標註中，代號是這一輪送進去的比例；沒有任何函釋標註時為 null */
  interpCitationAccuracy: number | null;
  /** 有送函釋的題目中，回答引用了函釋的比例 */
  interpCitedRate: number | null;
  /** 勞動部最低工資公告標註中，代號是這一輪送進去的比例；沒有任何公告標註時為 null */
  wageCitationAccuracy: number | null;
  /** 有送公告的題目中，回答引用了公告的比例 */
  wageCitedRate: number | null;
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
    partialRefusalRate: ratio(answerable.filter(({ score }) => score.partlyRefused).length, answerable.length),
    expectedCitationRate: ratio(answerable.filter(({ score }) => score.citedExpected).length, answerable.length),
    faqCitationAccuracy: ratio(
      scored.reduce((sum, { score }) => sum + score.verifiedFaqCitationCount, 0),
      scored.reduce((sum, { score }) => sum + score.faqCitationCount, 0),
    ),
    faqCitedRate: ratio(
      scored.filter(({ sample, score }) => (sample.faqLabels?.length ?? 0) > 0 && score.verifiedFaqCitationCount > 0).length,
      scored.filter(({ sample }) => (sample.faqLabels?.length ?? 0) > 0).length,
    ),
    interpCitationAccuracy: ratio(
      scored.reduce((sum, { score }) => sum + score.verifiedInterpCitationCount, 0),
      scored.reduce((sum, { score }) => sum + score.interpCitationCount, 0),
    ),
    interpCitedRate: ratio(
      scored.filter(({ sample, score }) => (sample.interpLabels?.length ?? 0) > 0 && score.verifiedInterpCitationCount > 0).length,
      scored.filter(({ sample }) => (sample.interpLabels?.length ?? 0) > 0).length,
    ),
    wageCitationAccuracy: ratio(
      scored.reduce((sum, { score }) => sum + score.verifiedWageCitationCount, 0),
      scored.reduce((sum, { score }) => sum + score.wageCitationCount, 0),
    ),
    wageCitedRate: ratio(
      scored.filter(({ sample, score }) => (sample.wageLabels?.length ?? 0) > 0 && score.verifiedWageCitationCount > 0).length,
      scored.filter(({ sample }) => (sample.wageLabels?.length ?? 0) > 0).length,
    ),
  };
}

/** 長問題的回答格式（PLAN.md §8 第 8 步）。 */
export interface FormatScore {
  /** 有編號列點（至少兩行以「1.」「2.」這類編號開頭） */
  sectioned: boolean;
  /** 有「要確認的事」段落 */
  hasConfirmSection: boolean;
  /** 這一題有補罰則條文 */
  penaltyProvided: boolean;
  /** 回答引用了補上的罰則條文 */
  penaltyCited: boolean;
}

export function scoreFormat(answer: string, retrievedKeys: readonly string[], penaltyKeys: readonly string[]): FormatScore {
  const numbered = answer.split('\n').filter((line) => /^\s*\d+\s*[.、．]/.test(line)).length;
  const cited = new Set(findCitations(answer, new Set(retrievedKeys)).map((citation) => citation.key));
  return {
    sectioned: numbered >= 2,
    hasConfirmSection: answer.includes('要確認的事'),
    penaltyProvided: penaltyKeys.length > 0,
    penaltyCited: penaltyKeys.some((key) => cited.has(key)),
  };
}

export interface FormatSummary {
  count: number;
  sectionedRate: number | null;
  confirmSectionRate: number | null;
  /** 有補罰則條文的題目中，回答引用到罰則的比例 */
  penaltyCitedRate: number | null;
  penaltyProvidedCount: number;
}

export function summarizeFormat(scores: readonly FormatScore[]): FormatSummary {
  const provided = scores.filter((score) => score.penaltyProvided);
  return {
    count: scores.length,
    sectionedRate: ratio(scores.filter((score) => score.sectioned).length, scores.length),
    confirmSectionRate: ratio(scores.filter((score) => score.hasConfirmSection).length, scores.length),
    penaltyCitedRate: ratio(provided.filter((score) => score.penaltyCited).length, provided.length),
    penaltyProvidedCount: provided.length,
  };
}

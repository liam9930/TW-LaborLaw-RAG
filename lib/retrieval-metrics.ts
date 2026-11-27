/** 檢索評測的一題（PLAN.md §6）。 */
export interface RetrievalSample {
  /** 預期條號，例如「勞動基準法:42」；空陣列表示刻意查不到的題目 */
  expected: readonly string[];
  /** 檢索結果的條號，依排名排序 */
  retrieved: readonly string[];
}

/** Recall@k：前 k 名中出現的預期條號 / 全部預期條號。 */
export function recallAt(sample: RetrievalSample, k: number): number {
  if (sample.expected.length === 0) throw new Error('沒有預期條號的題目不計算 recall');
  const top = new Set(sample.retrieved.slice(0, k));
  return sample.expected.filter((key) => top.has(key)).length / sample.expected.length;
}

/** 倒數排名：第一個正確條文排第 r 名得 1/r；都沒出現得 0。 */
export function reciprocalRank(sample: RetrievalSample): number {
  const expected = new Set(sample.expected);
  const index = sample.retrieved.findIndex((key) => expected.has(key));
  return index === -1 ? 0 : 1 / (index + 1);
}

export interface RetrievalSummary {
  answerableCount: number;
  unanswerableCount: number;
  recallAt5: number | null;
  recallAt8: number | null;
  mrr: number | null;
  /** 刻意查不到的題目中，仍然回傳了條文的比例（這些題目會送進 LLM，浪費 token 也可能被硬答） */
  unanswerableRetrievedRate: number | null;
}

const mean = (values: readonly number[]) => (values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length);

export function summarizeRetrieval(samples: readonly RetrievalSample[]): RetrievalSummary {
  const answerable = samples.filter((sample) => sample.expected.length > 0);
  const unanswerable = samples.filter((sample) => sample.expected.length === 0);
  return {
    answerableCount: answerable.length,
    unanswerableCount: unanswerable.length,
    recallAt5: mean(answerable.map((sample) => recallAt(sample, 5))),
    recallAt8: mean(answerable.map((sample) => recallAt(sample, 8))),
    mrr: mean(answerable.map(reciprocalRank)),
    unanswerableRetrievedRate: mean(unanswerable.map((sample) => (sample.retrieved.length > 0 ? 1 : 0))),
  };
}

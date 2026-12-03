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

/**
 * Hit@k：前 k 名至少出現一條預期條號得 1，否則 0。
 * 勞動部答案常連帶引用定義、罰則等條文，Recall 會因為「沒找齊」被扣分；這個指標看的是「有沒有找到可以回答的條文」。
 */
export function hitAt(sample: RetrievalSample, k: number): number {
  if (sample.expected.length === 0) throw new Error('沒有預期條號的題目不計算 hit');
  const expected = new Set(sample.expected);
  return sample.retrieved.slice(0, k).some((key) => expected.has(key)) ? 1 : 0;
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
  /** 前 5 / 8 名至少命中一條預期條號的題目比例 */
  hitAt5: number | null;
  hitAt8: number | null;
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
    hitAt5: mean(answerable.map((sample) => hitAt(sample, 5))),
    hitAt8: mean(answerable.map((sample) => hitAt(sample, 8))),
    mrr: mean(answerable.map(reciprocalRank)),
    unanswerableRetrievedRate: mean(unanswerable.map((sample) => (sample.retrieved.length > 0 ? 1 : 0))),
  };
}

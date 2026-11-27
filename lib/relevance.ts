/** 檢索結果的共同欄位：分數越高越相關。 */
export interface Scored {
  similarity: number;
}

export interface RelevanceOptions {
  /** 低於這個分數的結果不送進 prompt；全部都低於時視為查不到（PLAN.md §5.3） */
  minSimilarity: number;
  /** 最多送幾條進 prompt（PLAN.md §5.4，交給評測決定） */
  limit: number;
}

/** 留下分數夠高的前 limit 筆（依分數由高到低）；回傳空陣列表示查不到，不呼叫 LLM。 */
export function selectRelevant<T extends Scored>(results: readonly T[], { minSimilarity, limit }: RelevanceOptions): T[] {
  return results
    .filter((result) => result.similarity >= minSimilarity)
    .toSorted((a, b) => b.similarity - a.similarity)
    .slice(0, limit);
}

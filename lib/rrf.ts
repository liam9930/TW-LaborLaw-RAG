/** RRF 合併後的一筆結果。 */
export interface FusedItem {
  key: string;
  score: number;
}

/**
 * Reciprocal Rank Fusion（PLAN.md §5.2）：score = Σ 1 / (k + rank)，rank 從 1 開始。
 * 各清單內的 key 不可重複（重複時只算第一次出現的排名）。
 * 分數相同時，依在各清單中最早出現的位置排序，結果穩定可重現。
 */
export function reciprocalRankFusion(rankedLists: readonly (readonly string[])[], k: number): FusedItem[] {
  if (!Number.isFinite(k) || k < 0) throw new Error(`RRF 的 k 必須是非負數，收到 ${k}`);

  const scores = new Map<string, number>();
  const firstSeen = new Map<string, number>();
  for (const list of rankedLists) {
    const seen = new Set<string>();
    list.forEach((key, index) => {
      if (seen.has(key)) return;
      seen.add(key);
      scores.set(key, (scores.get(key) ?? 0) + 1 / (k + index + 1));
      firstSeen.set(key, Math.min(firstSeen.get(key) ?? Number.POSITIVE_INFINITY, index));
    });
  }

  return [...scores.entries()].map(([key, score]) => ({ key, score })).sort((a, b) => b.score - a.score || (firstSeen.get(a.key) ?? 0) - (firstSeen.get(b.key) ?? 0));
}

import { articleKey } from '@/lib/article-ref';
import type { RetrievedArticle } from '@/lib/chat-types';
import { reciprocalRankFusion } from '@/lib/rrf';

/** 檢索設定（PLAN.md §5.2、§5.4）。每個數字都是可調參數，改動要用評測數字佐證。 */
export interface RetrievalSettings {
  /** 條號精確比對：問題裡提到的條號永遠排最前面 */
  useExact: boolean;
  /** trigram 關鍵字檢索 */
  useKeyword: boolean;
  /** 向量、關鍵字各先取幾條 */
  candidateCount: number;
  /** 合併後最多回傳幾條（送進 prompt 的條數） */
  limit: number;
  /** RRF 的 k */
  rrfK: number;
  /** 向量相似度低於這個值的不採用 */
  minSimilarity: number;
  /** 關鍵字分數（word_similarity）低於這個值的不採用 */
  minKeywordScore: number;
}

export interface KeywordResult extends RetrievedArticle {
  /** word_similarity，0 到 1 */
  keywordScore: number;
}

export interface RetrievalSources {
  exact: readonly RetrievedArticle[];
  vector: readonly RetrievedArticle[];
  keyword: readonly KeywordResult[];
}

const keyOf = (article: RetrievedArticle) => articleKey(article.lawName, article.articleNo);

/**
 * 合併三路結果：條號精確比對排最前面，其餘用 RRF 合併向量與關鍵字的排名。
 * 低於門檻的結果先去掉；回傳空陣列表示查不到，不呼叫 LLM（PLAN.md §5.3）。
 */
export function combineResults(sources: RetrievalSources, settings: RetrievalSettings): RetrievedArticle[] {
  const vector = sources.vector.filter((article) => (article.similarity ?? 0) >= settings.minSimilarity);
  const keyword = settings.useKeyword ? sources.keyword.filter((article) => article.keywordScore >= settings.minKeywordScore) : [];
  const exact = settings.useExact ? sources.exact : [];

  // 同一條文可能出現在多路結果，保留向量那份（帶有相似度）
  const byKey = new Map<string, RetrievedArticle>();
  for (const article of [...vector, ...exact, ...keyword]) {
    if (!byKey.has(keyOf(article))) byKey.set(keyOf(article), article);
  }
  const pick = (key: string): RetrievedArticle => {
    const article = byKey.get(key);
    if (!article) throw new Error(`合併結果缺少條文：${key}`);
    const { lawName, lawCode, articleNo, chapter, content, sourceUrl, similarity } = article;
    return { lawName, lawCode, articleNo, chapter, content, sourceUrl, similarity };
  };

  const exactKeys = [...new Set(exact.map(keyOf))];
  const fused = reciprocalRankFusion([vector.map(keyOf), keyword.map(keyOf)], settings.rrfK)
    .map((item) => item.key)
    .filter((key) => !exactKeys.includes(key));

  return [...exactKeys, ...fused].slice(0, settings.limit).map(pick);
}

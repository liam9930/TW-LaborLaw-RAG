import type { RetrievedArticle } from '@/lib/chat-types';
import { embedQuery, toPgVector } from '@/lib/embed';
import { combineResults, type KeywordResult, type RetrievalSettings, type RetrievalSources } from '@/lib/hybrid';
import type { LawSource } from '@/lib/laws';
import { extractArticleRefs, type ArticleRef } from '@/lib/query-refs';
import { createAdminClient } from '@/lib/supabase';

/**
 * 連資料庫的檢索函式（server 端專用）。合併邏輯在 lib/hybrid.ts（純函式）。
 * 三路：條號精確比對、trigram 關鍵字、向量（PLAN.md §5.2）。
 */

interface ArticleRow {
  law_name: string;
  law_code: string;
  article_no: string;
  chapter: string | null;
  content: string;
  source_url: string;
}

const toArticle = (row: ArticleRow, similarity: number | null): RetrievedArticle => ({
  lawName: row.law_name,
  lawCode: row.law_code,
  articleNo: row.article_no,
  chapter: row.chapter ?? null,
  content: row.content,
  sourceUrl: row.source_url,
  similarity,
});

/** 向量檢索：問題算一次向量，呼叫 match_articles_vector。 */
export async function searchByVector(question: string, matchCount: number): Promise<RetrievedArticle[]> {
  const embedding = await embedQuery(question);
  const { data, error } = await createAdminClient().rpc('match_articles_vector', { query_embedding: toPgVector(embedding), match_count: matchCount });
  if (error) throw new Error(`向量檢索失敗：${error.message}`);
  return data.map((row) => toArticle(row, row.similarity));
}

/** 關鍵字檢索：呼叫 match_articles_keyword（pg_trgm word_similarity）。 */
export async function searchByKeyword(question: string, matchCount: number): Promise<KeywordResult[]> {
  const { data, error } = await createAdminClient().rpc('match_articles_keyword', { query_text: question, match_count: matchCount });
  if (error) throw new Error(`關鍵字檢索失敗：${error.message}`);
  return data.map((row) => ({ ...toArticle(row, null), keywordScore: row.score }));
}

/** 條號直查：沒指定法規時，到每一部收錄的法規找同一個條號。 */
export async function findArticle(law: LawSource | null, articleNo: string): Promise<RetrievedArticle[]> {
  let query = createAdminClient().from('law_articles').select('law_name, law_code, article_no, chapter, content, source_url').eq('article_no', articleNo);
  if (law) query = query.eq('law_code', law.code);
  const { data, error } = await query.order('law_code').order('part_no');
  if (error) throw new Error(`查詢條文失敗：${error.message}`);
  // 依款切分的條文有多列，每一列的 content 都是整條，每部法規只留一列
  const firstPerLaw = data.filter((row, index) => data.findIndex((other) => other.law_code === row.law_code) === index);
  return firstPerLaw.map((row) => toArticle(row, null));
}

/**
 * 條號精確比對。問題沒寫法規、而且不只一部法規有這一條時（例如「第 9 條是什麼意思」）不算精確比對，
 * 交給向量檢索判斷是哪一部，避免把每部法規的同號條文都排在最前面。
 */
async function findArticles(refs: readonly ArticleRef[]): Promise<RetrievedArticle[]> {
  const results = await Promise.all(
    refs.map(async (ref) => {
      const found = await findArticle(ref.law, ref.articleNo);
      return ref.law === null && found.length > 1 ? [] : found;
    }),
  );
  return results.flat();
}

/** 三路檢索的原始結果（評測時用同一份結果比較不同設定）。 */
export async function fetchSources(question: string, settings: Pick<RetrievalSettings, 'candidateCount' | 'useExact' | 'useKeyword'>): Promise<RetrievalSources> {
  const [exact, vector, keyword] = await Promise.all([
    settings.useExact ? findArticles(extractArticleRefs(question)) : Promise.resolve([]),
    searchByVector(question, settings.candidateCount),
    settings.useKeyword ? searchByKeyword(question, settings.candidateCount) : Promise.resolve([]),
  ]);
  return { exact, vector, keyword };
}

/** 檢索並合併；回傳空陣列表示查不到。 */
export async function retrieve(question: string, settings: RetrievalSettings): Promise<RetrievedArticle[]> {
  return combineResults(await fetchSources(question, settings), settings);
}

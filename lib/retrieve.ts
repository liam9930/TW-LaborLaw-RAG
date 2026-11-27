import type { RetrievedArticle } from '@/lib/chat-types';
import { embedQuery, toPgVector } from '@/lib/embed';
import type { LawSource } from '@/lib/laws';
import { createAdminClient } from '@/lib/supabase';

/**
 * 連資料庫的檢索函式（server 端專用）。純邏輯（門檻、排序）在 lib/relevance.ts。
 * 第 3 步只有向量檢索；第 4 步再加條號精確比對、trigram 與 RRF。
 */

/** 向量檢索：問題算一次向量，呼叫 match_articles_vector。 */
export async function searchByVector(question: string, matchCount: number): Promise<RetrievedArticle[]> {
  const embedding = await embedQuery(question);
  const { data, error } = await createAdminClient().rpc('match_articles_vector', {
    query_embedding: toPgVector(embedding),
    match_count: matchCount,
  });
  if (error) throw new Error(`向量檢索失敗：${error.message}`);
  return data.map((row) => ({
    lawName: row.law_name,
    lawCode: row.law_code,
    articleNo: row.article_no,
    chapter: row.chapter ?? null,
    content: row.content,
    sourceUrl: row.source_url,
    similarity: row.similarity,
  }));
}

/** 條號直查：沒指定法規時，到每一部收錄的法規找同一個條號。 */
export async function findArticle(law: LawSource | null, articleNo: string): Promise<RetrievedArticle[]> {
  let query = createAdminClient().from('law_articles').select('law_name, law_code, article_no, chapter, content, source_url').eq('article_no', articleNo);
  if (law) query = query.eq('law_code', law.code);
  const { data, error } = await query.order('law_code');
  if (error) throw new Error(`查詢條文失敗：${error.message}`);
  return data.map((row) => ({
    lawName: row.law_name,
    lawCode: row.law_code,
    articleNo: row.article_no,
    chapter: row.chapter,
    content: row.content,
    sourceUrl: row.source_url,
    similarity: null,
  }));
}

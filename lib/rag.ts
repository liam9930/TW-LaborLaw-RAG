import { parseArticleOnlyQuery } from '@/lib/article-ref';
import type { RetrievedArticle } from '@/lib/chat-types';
import { LAWS } from '@/lib/laws';
import { buildSystemPrompt, buildUserPrompt, formatArticleReply, NOT_FOUND_PHRASE, NOT_FOUND_REPLY } from '@/lib/prompt';
import { selectRelevant } from '@/lib/relevance';
import { findArticle, searchByVector } from '@/lib/retrieve';

/**
 * 檢索參數（PLAN.md §5.2、§5.4），之後用評測數字調整。
 * - candidateCount：向量檢索先取幾條
 * - limit：最多送幾條進 prompt
 * - minSimilarity：2026-11-27 實測，相關問題第一名約 0.73–0.83，無關問題（天氣、拉麵、房貸）最高約 0.56，先取中間值
 */
export const RETRIEVAL_SETTINGS = { candidateCount: 8, limit: 5, minSimilarity: 0.62 } as const;

/** 回答方式：直接回覆（條號直查、查不到）不呼叫 LLM；其餘把條文和問題交給 LLM。 */
export type AnswerPlan =
  | { kind: 'direct'; reason: 'article-lookup' | 'article-missing' | 'not-found'; articles: RetrievedArticle[]; reply: string }
  | { kind: 'llm'; articles: RetrievedArticle[]; system: string; prompt: string };

/** Route Handler 與回答評測共用：決定這一題要怎麼回答。 */
export async function planAnswer(question: string): Promise<AnswerPlan> {
  // 1. 只輸入條號：直接回條文，不呼叫 LLM（PLAN.md §5.4）
  const articleQuery = parseArticleOnlyQuery(question);
  if (articleQuery) {
    const articles = await findArticle(articleQuery.law, articleQuery.articleNo);
    if (articles.length > 0) {
      return { kind: 'direct', reason: 'article-lookup', articles, reply: formatArticleReply(articles) };
    }
    const lawNames = articleQuery.law ? `《${articleQuery.law.name}》` : LAWS.map((law) => `《${law.name}》`).join('、');
    return { kind: 'direct', reason: 'article-missing', articles: [], reply: `${NOT_FOUND_PHRASE}${lawNames}第 ${articleQuery.articleNo} 條（可能不存在或已刪除）。` };
  }

  // 2. 向量檢索，分數全部過低就直接回查不到，不呼叫 LLM（PLAN.md §5.3）
  const candidates = await searchByVector(question, RETRIEVAL_SETTINGS.candidateCount);
  const articles = selectRelevant(
    candidates.map((article) => ({ ...article, similarity: article.similarity ?? 0 })),
    RETRIEVAL_SETTINGS,
  );
  if (articles.length === 0) {
    return { kind: 'direct', reason: 'not-found', articles: [], reply: NOT_FOUND_REPLY };
  }

  return { kind: 'llm', articles, system: buildSystemPrompt(), prompt: buildUserPrompt(question, articles) };
}

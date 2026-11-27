import { parseArticleOnlyQuery } from '@/lib/article-ref';
import type { RetrievedArticle } from '@/lib/chat-types';
import { LAWS } from '@/lib/laws';
import { buildSystemPrompt, buildUserPrompt, formatArticleReply, NOT_FOUND_PHRASE, NOT_FOUND_REPLY } from '@/lib/prompt';
import { findArticle, retrieve } from '@/lib/retrieve';
import { RETRIEVAL_SETTINGS } from '@/lib/retrieval-settings';

/** 回答方式：直接回覆（條號直查、查不到）不呼叫 LLM；其餘把條文和問題交給 LLM。 */
export type AnswerPlan =
  | { kind: 'direct'; reason: 'article-lookup' | 'article-missing' | 'not-found' | 'popular'; articles: RetrievedArticle[]; reply: string }
  | { kind: 'llm'; articles: RetrievedArticle[]; system: string; prompt: string };

export interface PlanOptions {
  /** 上一則使用者問題；這一輪單獨檢索查不到時，合併上一題再檢索一次（追問，例如「那休息日呢」） */
  previousQuestion?: string;
}

/** Route Handler 與回答評測共用：決定這一題要怎麼回答。 */
export async function planAnswer(question: string, options: PlanOptions = {}): Promise<AnswerPlan> {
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

  // 2. 混合檢索；全部低於門檻就直接回查不到，不呼叫 LLM（PLAN.md §5.3）
  let articles = await retrieve(question, RETRIEVAL_SETTINGS);
  if (articles.length === 0 && options.previousQuestion) {
    articles = await retrieve(`${options.previousQuestion}\n${question}`, RETRIEVAL_SETTINGS);
  }
  if (articles.length === 0) {
    return { kind: 'direct', reason: 'not-found', articles: [], reply: NOT_FOUND_REPLY };
  }

  return { kind: 'llm', articles, system: buildSystemPrompt(), prompt: buildUserPrompt(question, articles) };
}

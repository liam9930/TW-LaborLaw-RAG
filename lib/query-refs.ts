import { parseArticleOnlyQuery } from '@/lib/article-ref';
import { findCitations } from '@/lib/citations';
import { findLaw, type LawSource } from '@/lib/laws';

/** 問題中提到的條號；law 為 null 表示沒寫法規，要到每一部收錄的法規找。 */
export interface ArticleRef {
  law: LawSource | null;
  articleNo: string;
}

/**
 * 從問題抓出條號，給「條號精確比對」使用（PLAN.md §5.2 第 1 路）。
 * 例如「勞基法第 38 條特休沒休完怎麼辦」→ 勞動基準法 38；「勞基法 24」這種只有條號的輸入也算。
 */
export function extractArticleRefs(question: string): ArticleRef[] {
  const articleOnly = parseArticleOnlyQuery(question);
  if (articleOnly) return [articleOnly];

  const refs: ArticleRef[] = [];
  const seen = new Set<string>();
  for (const citation of findCitations(question, new Set())) {
    const key = `${citation.lawName ?? '*'}:${citation.articleNo}`;
    if (seen.has(key)) continue;
    seen.add(key);
    refs.push({ law: citation.lawName === null ? null : (findLaw(citation.lawName) ?? null), articleNo: citation.articleNo });
  }
  return refs;
}

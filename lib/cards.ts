import { articleKey } from '@/lib/article-ref';
import type { RetrievedArticle } from '@/lib/chat-types';
import type { Citation } from '@/lib/citations';

export interface ArrangedCards {
  /** 回答中引用、且通過引用檢查的條文，依第一次被引用的順序 */
  cited: RetrievedArticle[];
  /** 這一輪有檢索到、但回答沒有引用的條文 */
  others: RetrievedArticle[];
}

/**
 * 決定引用卡片的順序（PLAN.md §5.5）。卡片只來自檢索結果；
 * 回答中無法驗證的條號（不在檢索結果裡）不會產生卡片。
 */
export function arrangeCards(articles: readonly RetrievedArticle[], citations: readonly Citation[]): ArrangedCards {
  const byKey = new Map(articles.map((article) => [articleKey(article.lawName, article.articleNo), article]));
  const citedKeys: string[] = [];
  for (const citation of citations) {
    if (citation.verified && citation.key !== null && byKey.has(citation.key) && !citedKeys.includes(citation.key)) citedKeys.push(citation.key);
  }
  return {
    cited: citedKeys.map((key) => byKey.get(key)).filter((article): article is RetrievedArticle => article !== undefined),
    others: articles.filter((article) => !citedKeys.includes(articleKey(article.lawName, article.articleNo))),
  };
}

/** 卡片的本文摘要：取開頭，超過 maxLength 字時截斷並加上「…」。 */
export function summarizeContent(content: string, maxLength = 90): string {
  const flat = content.replace(/\s*\n\s*/g, ' ').trim();
  return flat.length <= maxLength ? flat : `${flat.slice(0, maxLength)}…`;
}

/** 卡片的 HTML id，條號標籤用 #id 連到卡片。只用安全字元。 */
export function cardId(messageId: string, lawCode: string, articleNo: string): string {
  return `card-${messageId}-${lawCode}-${articleNo}`.replace(/[^\w-]/g, '_');
}

/** 勞動部問答卡片的 HTML id（回答裡的「勞動部問答 A」標籤連到這裡）。 */
export function faqCardId(messageId: string, label: string): string {
  return `faq-${messageId}-${label}`.replace(/[^\w-]/g, '_');
}

/** 勞動部最低工資公告卡片的 HTML id（回答裡的「勞動部公告 A」標籤連到這裡）。 */
export function wageCardId(messageId: string, label: string): string {
  return `wage-${messageId}-${label}`.replace(/[^\w-]/g, '_');
}

/** 勞動部函釋卡片的 HTML id（回答裡的「勞動部函釋 A」標籤連到這裡）。 */
export function interpCardId(messageId: string, label: string): string {
  return `interp-${messageId}-${label}`.replace(/[^\w-]/g, '_');
}

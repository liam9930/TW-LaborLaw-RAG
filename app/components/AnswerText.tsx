import { articleKey } from '@/lib/article-ref';
import type { RetrievedArticle } from '@/lib/chat-types';
import { findCitations, segmentAnswer } from '@/lib/citations';

/**
 * 回答本文：條號標註經過引用檢查（lib/citations.ts）。
 * 在這一輪檢索結果裡的條號畫成標籤；不在的標示「無法驗證」，不做成可點的標籤。
 */
export function AnswerText({ text, articles }: { text: string; articles: readonly RetrievedArticle[] }) {
  const retrievedKeys = new Set(articles.map((article) => articleKey(article.lawName, article.articleNo)));
  const segments = segmentAnswer(text, findCitations(text, retrievedKeys));

  return (
    <p className="leading-7 whitespace-pre-wrap">
      {segments.map((segment, index) => {
        if (segment.type === 'text') return <span key={index}>{segment.text}</span>;
        const { citation } = segment;
        return citation.verified ? (
          <span key={index} className="rounded bg-emerald-100 px-1 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100">
            {citation.text}
          </span>
        ) : (
          <span key={index} className="rounded bg-amber-100 px-1 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100" title="這個條號不在這次檢索到的條文裡，無法驗證">
            {citation.text}
            <span className="ml-1 text-xs">（無法驗證）</span>
          </span>
        );
      })}
    </p>
  );
}

import { cardId } from '@/lib/cards';
import type { RetrievedArticle } from '@/lib/chat-types';
import { segmentAnswer, type Citation } from '@/lib/citations';

/**
 * 回答本文：條號標註經過引用檢查（lib/citations.ts）。
 * 在這一輪檢索結果裡的條號做成可點的標籤，連到下方的引用卡片；不在的標示「無法驗證」，不可點。
 */
export function AnswerText({ messageId, text, citations, articles }: { messageId: string; text: string; citations: readonly Citation[]; articles: readonly RetrievedArticle[] }) {
  const segments = segmentAnswer(text, citations);
  const lawCodeOf = (lawName: string | null) => articles.find((article) => article.lawName === lawName)?.lawCode;

  return (
    <p className="leading-7 whitespace-pre-wrap">
      {segments.map((segment, index) => {
        if (segment.type === 'text') return <span key={index}>{segment.text}</span>;
        const { citation } = segment;
        const lawCode = lawCodeOf(citation.lawName);
        if (citation.verified && lawCode) {
          return (
            <a
              key={index}
              href={`#${cardId(messageId, lawCode, citation.articleNo)}`}
              className="rounded bg-emerald-100 px-1 text-emerald-900 no-underline hover:bg-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-100 dark:hover:bg-emerald-900/70"
            >
              {citation.text}
            </a>
          );
        }
        return (
          <span key={index} className="rounded bg-amber-100 px-1 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100" title="這個條號不在這次檢索到的條文裡，無法驗證">
            {citation.text}
            <span className="ml-1 text-xs">（無法驗證）</span>
          </span>
        );
      })}
    </p>
  );
}

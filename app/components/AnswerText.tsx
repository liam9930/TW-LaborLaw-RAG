import { cardId, faqCardId, interpCardId } from '@/lib/cards';
import type { RetrievedArticle } from '@/lib/chat-types';
import { segmentAnswer, type Citation } from '@/lib/citations';
import type { FaqCitation } from '@/lib/faq';
import type { InterpCitation } from '@/lib/interp';

/**
 * 回答本文：條號標註經過引用檢查（lib/citations.ts）。
 * 在這一輪檢索結果裡的條號做成可點的標籤，連到下方的引用卡片；不在的標示「無法驗證」，不可點。
 * 串流中（streaming）在文字最後顯示閃爍的游標。
 */
export function AnswerText({
  messageId,
  text,
  citations,
  faqCitations,
  interpCitations,
  articles,
  streaming = false,
}: {
  messageId: string;
  text: string;
  citations: readonly Citation[];
  faqCitations: readonly FaqCitation[];
  interpCitations: readonly InterpCitation[];
  articles: readonly RetrievedArticle[];
  streaming?: boolean;
}) {
  const segments = segmentAnswer(text, citations, faqCitations, interpCitations);
  const lawCodeOf = (lawName: string | null) => articles.find((article) => article.lawName === lawName)?.lawCode;

  return (
    <p className="leading-8 whitespace-pre-wrap">
      {segments.map((segment, index) => {
        if (segment.type === 'text') return <span key={index}>{segment.text}</span>;
        if (segment.type === 'faq') {
          // 勞動部問答標籤用天藍色，和條文（嘴紅色）分開；代號不是這一輪送進去的就標示無法驗證
          return segment.citation.verified ? (
            <a
              key={index}
              href={`#${faqCardId(messageId, segment.citation.label)}`}
              className="rounded bg-sky-100 px-1 text-sky-900 no-underline hover:bg-sky-200 dark:bg-sky-900/40 dark:text-sky-100 dark:hover:bg-sky-900/70"
            >
              {segment.citation.text}
            </a>
          ) : (
            <span key={index} className="rounded bg-amber-100 px-1 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100" title="這個問答代號不在這次檢索到的問答裡，無法驗證">
              {segment.citation.text}
              <span className="ml-1 text-xs">（無法驗證）</span>
            </span>
          );
        }
        if (segment.type === 'interp') {
          // 勞動部函釋標籤用紫色，和條文（嘴紅色）、問答（天藍色）分開
          return segment.citation.verified ? (
            <a
              key={index}
              href={`#${interpCardId(messageId, segment.citation.label)}`}
              className="rounded bg-violet-100 px-1 text-violet-900 no-underline hover:bg-violet-200 dark:bg-violet-900/40 dark:text-violet-100 dark:hover:bg-violet-900/70"
            >
              {segment.citation.text}
            </a>
          ) : (
            <span key={index} className="rounded bg-amber-100 px-1 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100" title="這個函釋代號不在這次檢索到的函釋裡，無法驗證">
              {segment.citation.text}
              <span className="ml-1 text-xs">（無法驗證）</span>
            </span>
          );
        }
        const { citation } = segment;
        const lawCode = lawCodeOf(citation.lawName);
        if (citation.verified && lawCode) {
          return (
            <a key={index} href={`#${cardId(messageId, lawCode, citation.articleNo)}`} className="rounded-md bg-cite px-1.5 font-medium text-cite-fg no-underline hover:bg-cite-hover">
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
      {streaming && <span aria-hidden="true" className="answer-caret" />}
    </p>
  );
}

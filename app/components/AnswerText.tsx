'use client';

import { articleKey } from '@/lib/article-ref';
import { groupSentences, sameAsPrevious } from '@/lib/answer-sentences';
import { cardId, faqCardId, interpCardId, summarizeContent, wageCardId } from '@/lib/cards';
import type { RetrievedArticle, RetrievedFaq, RetrievedInterp, WageNotice } from '@/lib/chat-types';
import { segmentAnswer, type AnswerSegment, type Citation } from '@/lib/citations';
import type { FaqCitation } from '@/lib/faq';
import type { InterpCitation } from '@/lib/interp';
import { describeWageNotice, WAGE_STATUS_TEXT, type WageCitation } from '@/lib/minimum-wage';
import { CitationTag, type TagPreview } from './CitationTag';

/** 預覽浮窗的本文最多幾個字 */
const PREVIEW_CHARS = 120;

/** 一個通過引用檢查的標籤：連到哪張卡片、預覽內容；沒通過或找不到來源時為 null */
interface ResolvedTag {
  cardId: string;
  preview: TagPreview;
}

/**
 * 回答本文：條號標註經過引用檢查（lib/citations.ts）。
 * 在這一輪檢索結果裡的條號做成可點的標籤（CitationTag：預覽、捲到卡片、蓋章動畫），不在的標示「無法驗證」，不可點。
 * 跟前一句引用同一個來源的標籤縮成淡色的「同上」（lib/answer-sentences.ts 的 sameAsPrevious），一樣可預覽、可點。
 * highlightedCardId：滑鼠移到某張卡片上時，標出引用它的句子。
 * 串流中（streaming）在文字最後顯示閃爍的游標。
 */
export function AnswerText({
  messageId,
  text,
  citations,
  faqCitations,
  interpCitations,
  wageCitations = [],
  articles,
  faqs,
  interps,
  wages = [],
  streaming = false,
  highlightedCardId = null,
}: {
  messageId: string;
  text: string;
  citations: readonly Citation[];
  faqCitations: readonly FaqCitation[];
  interpCitations: readonly InterpCitation[];
  wageCitations?: readonly WageCitation[];
  articles: readonly RetrievedArticle[];
  faqs: readonly RetrievedFaq[];
  interps: readonly RetrievedInterp[];
  wages?: readonly WageNotice[];
  streaming?: boolean;
  highlightedCardId?: string | null;
}) {
  const sentences = groupSentences(segmentAnswer(text, citations, faqCitations, interpCitations, wageCitations));
  const repeated = sameAsPrevious(sentences);

  function resolve(segment: AnswerSegment): ResolvedTag | null {
    if (segment.type === 'text' || !segment.citation.verified) return null;
    if (segment.type === 'faq') {
      const faq = faqs.find((item) => item.label === segment.citation.label);
      return faq
        ? { cardId: faqCardId(messageId, faq.label), preview: { badge: `勞動部問答 ${faq.label}（不是法律條文）`, title: faq.question, body: summarizeContent(faq.answer, PREVIEW_CHARS) } }
        : null;
    }
    if (segment.type === 'interp') {
      const interp = interps.find((item) => item.label === segment.citation.label);
      return interp
        ? {
            cardId: interpCardId(messageId, interp.label),
            preview: {
              badge: `勞動部函釋 ${interp.label}（行政解釋，不是法律條文）`,
              title: interp.subject,
              meta: `${interp.issuer}・${interp.docNo}${interp.issuedOn ? `・${interp.issuedOn}` : ''}`,
              body: summarizeContent(interp.body, PREVIEW_CHARS),
            },
          }
        : null;
    }
    if (segment.type === 'wage') {
      const wage = wages.find((item) => item.label === segment.citation.label);
      return wage
        ? {
            cardId: wageCardId(messageId, wage.label),
            preview: {
              badge: `勞動部公告 ${wage.label}（不是法律條文）`,
              title: `${wage.name}（${WAGE_STATUS_TEXT[wage.status]}）`,
              meta: `勞動部 ${wage.announcedOn} 發布`,
              body: describeWageNotice(wage),
            },
          }
        : null;
    }
    const { key } = segment.citation;
    const article = key === null ? undefined : articles.find((item) => articleKey(item.lawName, item.articleNo) === key);
    return article
      ? {
          cardId: cardId(messageId, article.lawCode, article.articleNo),
          preview: { badge: '法條原文', title: `${article.lawName} 第 ${article.articleNo} 條`, meta: article.chapter ?? undefined, body: summarizeContent(article.content, PREVIEW_CHARS) },
        }
      : null;
  }

  function renderSegment(segment: AnswerSegment, index: number, ditto: boolean) {
    if (segment.type === 'text') return <span key={index}>{segment.text}</span>;
    const tag = resolve(segment);
    if (tag && ditto) {
      return (
        <CitationTag
          key={index}
          cardId={tag.cardId}
          className="rounded-md px-1 text-sm text-muted underline decoration-dotted underline-offset-4 hover:bg-cite hover:text-cite-fg"
          preview={tag.preview}
          stamp={streaming}
          cardsReady={!streaming}
          label={`同上：${segment.citation.text}`}
        >
          同上
        </CitationTag>
      );
    }
    if (tag) {
      // 條文用嘴紅色、勞動部問答用天藍色、函釋用紫色、最低工資公告用綠色，四種來源分開
      const className =
        segment.type === 'faq'
          ? 'rounded bg-sky-100 px-1 text-sky-900 no-underline hover:bg-sky-200 dark:bg-sky-900/40 dark:text-sky-100 dark:hover:bg-sky-900/70'
          : segment.type === 'interp'
            ? 'rounded bg-violet-100 px-1 text-violet-900 no-underline hover:bg-violet-200 dark:bg-violet-900/40 dark:text-violet-100 dark:hover:bg-violet-900/70'
            : segment.type === 'wage'
              ? 'rounded bg-emerald-100 px-1 text-emerald-900 no-underline hover:bg-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-100 dark:hover:bg-emerald-900/70'
              : 'rounded-md bg-cite px-1.5 font-medium text-cite-fg no-underline hover:bg-cite-hover';
      return (
        <CitationTag key={index} cardId={tag.cardId} className={className} preview={tag.preview} stamp={streaming} cardsReady={!streaming}>
          {segment.citation.text}
        </CitationTag>
      );
    }
    const kind =
      segment.type === 'faq'
        ? '這個問答代號不在這次檢索到的問答裡'
        : segment.type === 'interp'
          ? '這個函釋代號不在這次檢索到的函釋裡'
          : segment.type === 'wage'
            ? '這個公告代號不在這次提供的最低工資公告裡'
            : '這個條號不在這次檢索到的條文裡';
    return (
      <span key={index} className="rounded bg-amber-100 px-1 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100" title={`${kind}，無法驗證`}>
        {segment.citation.text}
        <span className="ml-1 text-xs">（無法驗證）</span>
      </span>
    );
  }

  return (
    // 串流中才加淡入：回答完成後換成「查不到」虛線框時會重新掛載，不要再淡入一次
    <p data-tour="answer" className={streaming ? 'answer-reveal leading-8 whitespace-pre-wrap' : 'leading-8 whitespace-pre-wrap'}>
      {sentences.map((sentence, sentenceIndex) => {
        const lit = highlightedCardId !== null && sentence.some((segment) => resolve(segment)?.cardId === highlightedCardId);
        return (
          <span key={sentenceIndex} className={lit ? 'cite-sentence cite-sentence-lit' : 'cite-sentence'}>
            {sentence.map((segment, index) => renderSegment(segment, index, repeated[sentenceIndex]))}
          </span>
        );
      })}
      {streaming && <span aria-hidden="true" className="answer-caret" />}
    </p>
  );
}

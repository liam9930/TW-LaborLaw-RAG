'use client';

import { useCallback, useState, type CSSProperties, type ReactNode } from 'react';
import { formatAnswerForCopy } from '@/lib/answer-copy';
import { isNotFoundAnswer } from '@/lib/answer-state';
import { articleKey } from '@/lib/article-ref';
import { analyzeAnswer } from '@/lib/answer-sources';
import { cardId, faqCardId, interpCardId, wageCardId } from '@/lib/cards';
import type { ArticlesData, ChatUIMessage } from '@/lib/chat-types';
import { AnswerActions, StoppedNotice } from './AnswerActions';
import { AnswerText } from './AnswerText';
import { CitationCard } from './CitationCard';
import { FaqCard } from './FaqCard';
import { InterpCard } from './InterpCard';
import { NextSteps } from './NextSteps';
import { AnswerAvatar, PendingAnswer } from './PendingAnswer';
import { WageCard } from './WageCard';

export function messageText(message: ChatUIMessage): string {
  return message.parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('');
}

function messageArticles(message: ChatUIMessage): ArticlesData {
  return message.parts.find((part) => part.type === 'data-articles')?.data ?? { articles: [], officialLinks: {} };
}

/** 引用檢查後的一則回答：本文、這一輪的來源，以及引用整理（lib/answer-sources.ts，和熱門問題靜態頁共用）。 */
export function analyzeMessage(message: ChatUIMessage) {
  const text = messageText(message);
  const { articles, officialLinks, showNextSteps, faqDirect = false, faqs = [], interps = [], wages = [] } = messageArticles(message);
  return { text, articles, faqs, interps, wages, officialLinks, showNextSteps, faqDirect, ...analyzeAnswer(text, articles, faqs, interps, wages) };
}

/** 一則回答的卡片區 id，小鵲的提示「送來 N 張條文卡」點了會捲到這裡 */
export const sourcesId = (messageId: string) => `sources-${messageId}`;

/**
 * 卡片區捲進畫面（上緣進到畫面上方四分之三）時才回傳 true，只觸發一次（PLAN.md §8 第 11 步分鏡 3）。
 * 不支援 IntersectionObserver 的瀏覽器直接顯示。
 */
function useRevealOnce() {
  const [revealed, setRevealed] = useState(false);
  const ref = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node || revealed) return;
      if (typeof IntersectionObserver === 'undefined') {
        setRevealed(true);
        return;
      }
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            setRevealed(true);
            observer.disconnect();
          }
        },
        { rootMargin: '0px 0px -25% 0px' },
      );
      observer.observe(node);
      return () => observer.disconnect();
    },
    [revealed],
  );
  return [ref, revealed] as const;
}

/**
 * 送卡片動畫的一張卡片：卡片區捲進畫面後依序落下（globals.css 的 .deliver-card），減少動態效果時直接顯示。
 * 滑鼠移上去（或鍵盤聚焦在卡片內）時通知回答本文，標出引用這張卡片的句子。
 */
function Delivered({ index, revealed, cardId, onHighlight, children }: { index: number; revealed: boolean; cardId: string; onHighlight: (cardId: string | null) => void; children: ReactNode }) {
  return (
    <div
      className={revealed ? 'deliver-card' : 'deliver-wait'}
      style={{ '--deliver-index': index } as CSSProperties}
      onPointerEnter={(event) => event.pointerType === 'mouse' && onHighlight(cardId)}
      onPointerLeave={(event) => event.pointerType === 'mouse' && onHighlight(null)}
      onFocus={() => onHighlight(cardId)}
      onBlur={() => onHighlight(null)}
    >
      {children}
    </div>
  );
}

/**
 * 一則回答：本文（條號標籤經過引用檢查）+ 引用卡片。
 * 直接顯示勞動部問答原文的回答（PLAN.md §8 第 16 步）在本文上方標「勞動部常見問答原文」，最後一則另有「請小鵲依條文回答」。
 * 串流期間只顯示本文；完成後卡片區捲進畫面時，卡片依序落下（PLAN.md §8 第 11 步）。整題查不到時用虛線框。
 */
export function AssistantMessage({
  message,
  question,
  streaming,
  stopped,
  onRetry,
  onAskWithArticles,
  enterAt,
}: {
  message: ChatUIMessage;
  question: string;
  streaming: boolean;
  stopped: boolean;
  onRetry?: () => void;
  /** 直接顯示原文的回答：改請小鵲依條文回答（照一般提問走 LLM） */
  onAskWithArticles?: () => void;
  enterAt?: number;
}) {
  const {
    text,
    articles,
    faqs,
    interps,
    wages,
    officialLinks,
    showNextSteps,
    faqDirect,
    faqCitations,
    citedFaqs,
    interpCitations,
    citedInterps,
    wageCitations,
    citedWages,
    citations,
    cited,
    others,
    verifiedCount,
  } = analyzeMessage(message);
  const [sourcesRef, revealed] = useRevealOnce();
  /** 滑鼠所在的卡片，回答本文標出引用它的句子 */
  const [highlightedCardId, setHighlightedCardId] = useState<string | null>(null);
  const card = (article: (typeof articles)[number]) => (
    <CitationCard key={articleKey(article.lawName, article.articleNo)} messageId={message.id} article={article} officialLinks={officialLinks[articleKey(article.lawName, article.articleNo)] ?? []} />
  );
  const answer = (
    <AnswerText
      messageId={message.id}
      text={text}
      citations={citations}
      faqCitations={faqCitations}
      interpCitations={interpCitations}
      wageCitations={wageCitations}
      articles={articles}
      faqs={faqs}
      interps={interps}
      wages={wages}
      streaming={streaming}
      highlightedCardId={highlightedCardId}
    />
  );
  const actions = !streaming && text.trim() !== '' && (
    <AnswerActions copyText={formatAnswerForCopy({ question, text, articles: cited, faqs: citedFaqs, interps: citedInterps, wages: citedWages })} stopped={stopped} onRetry={onRetry} />
  );
  const otherCards = others.length > 0 && (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted">其他檢索到、但回答沒有引用的條文（{others.length} 條）</summary>
      <div className="mt-2 flex flex-col gap-2">{others.map(card)}</div>
    </details>
  );

  // 串流剛開始：已收到檢索結果、文字還沒出來
  if (streaming && text.trim() === '') {
    return <PendingAnswer articles={articles} faqCount={faqs.length} interpCount={interps.length} enterAt={enterAt} />;
  }

  // 還沒出字就結束：AI SDK 已建立空的回答訊息，不留空白泡泡。按了停止的改成一行說明；出錯的不顯示（下方有錯誤訊息與重試）
  if (!streaming && text.trim() === '') {
    return stopped ? (
      <li>
        <StoppedNotice onRetry={onRetry} />
      </li>
    ) : null;
  }

  if (!streaming && !stopped && isNotFoundAnswer(text, verifiedCount)) {
    return (
      <li className="flex flex-col gap-3 rounded-2xl border border-dashed border-line bg-surface px-5 py-4">
        {answer}
        {actions}
        {otherCards}
      </li>
    );
  }

  let deliverIndex = 0;

  return (
    <li className="flex items-start gap-2 sm:gap-3">
      <AnswerAvatar />
      <div className="flex min-w-0 flex-1 flex-col gap-4 rounded-2xl rounded-tl-sm border border-line bg-surface px-4 py-4 sm:px-5">
        {faqDirect && <p className="w-fit rounded bg-sky-100 px-1.5 text-xs text-sky-900 dark:bg-sky-900/50 dark:text-sky-100">勞動部常見問答原文</p>}
        {answer}
        {actions}
        {faqDirect && onAskWithArticles && !streaming && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button type="button" onClick={onAskWithArticles} className="min-h-11 rounded-xl border border-line px-3 text-sm text-primary-strong disabled:opacity-40">
              請小鵲依條文回答
            </button>
            <p className="text-xs text-muted">小鵲會依現行條文重新整理一次回答</p>
          </div>
        )}
        {!streaming && (
          <div ref={sourcesRef} id={sourcesId(message.id)} className="flex scroll-mt-6 flex-col gap-4">
            {cited.length > 0 && (
              <section aria-label="引用條文" className="flex flex-col gap-2">
                <h2 className="text-sm font-bold text-muted">引用條文</h2>
                {cited.map((article) => (
                  <Delivered
                    key={articleKey(article.lawName, article.articleNo)}
                    index={deliverIndex++}
                    revealed={revealed}
                    cardId={cardId(message.id, article.lawCode, article.articleNo)}
                    onHighlight={setHighlightedCardId}
                  >
                    {card(article)}
                  </Delivered>
                ))}
              </section>
            )}
            {citedFaqs.length > 0 && (
              <section aria-label="勞動部問答" className="flex flex-col gap-2">
                <h2 className="text-sm font-bold text-muted">勞動部問答（勞動部說明，不是法律條文）</h2>
                {citedFaqs.map((faq) => (
                  <Delivered key={faq.label} index={deliverIndex++} revealed={revealed} cardId={faqCardId(message.id, faq.label)} onHighlight={setHighlightedCardId}>
                    <FaqCard messageId={message.id} faq={faq} />
                  </Delivered>
                ))}
              </section>
            )}
            {citedInterps.length > 0 && (
              <section aria-label="勞動部函釋" className="flex flex-col gap-2">
                <h2 className="text-sm font-bold text-muted">勞動部函釋（行政解釋，不是法律條文）</h2>
                {citedInterps.map((interp) => (
                  <Delivered key={interp.label} index={deliverIndex++} revealed={revealed} cardId={interpCardId(message.id, interp.label)} onHighlight={setHighlightedCardId}>
                    <InterpCard messageId={message.id} interp={interp} />
                  </Delivered>
                ))}
              </section>
            )}
            {citedWages.length > 0 && (
              <section aria-label="勞動部最低工資公告" className="flex flex-col gap-2">
                <h2 className="text-sm font-bold text-muted">勞動部最低工資公告（公告金額，不是法律條文）</h2>
                {citedWages.map((wage) => (
                  <Delivered key={wage.label} index={deliverIndex++} revealed={revealed} cardId={wageCardId(message.id, wage.label)} onHighlight={setHighlightedCardId}>
                    <WageCard messageId={message.id} wage={wage} />
                  </Delivered>
                ))}
              </section>
            )}
            {showNextSteps && <NextSteps />}
            {otherCards}
          </div>
        )}
      </div>
    </li>
  );
}

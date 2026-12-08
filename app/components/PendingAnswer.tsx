'use client';

import { useLayoutEffect, useRef } from 'react';
import { articleKey } from '@/lib/article-ref';
import type { RetrievedArticle } from '@/lib/chat-types';
import { citationName, findLaw } from '@/lib/laws';
import { MagpieMark } from './Magpie';

/** 回答旁的小鵲頭像（手機寬度也顯示，縮小一點） */
export function AnswerAvatar() {
  return (
    <span className="mt-1 shrink-0 rounded-full bg-surface p-1 ring-1 ring-line">
      <MagpieMark size={28} detailed={false} className="size-6 sm:size-7" />
    </span>
  );
}

const articleLabel = (article: RetrievedArticle) => {
  const law = findLaw(article.lawName);
  return `${law ? citationName(law) : article.lawName} 第 ${article.articleNo} 條`;
};

/** 回答泡泡在送出後多久開始進場（和 globals.css 的 .answer-enter 一致），讓使用者的問題先出現 */
const ANSWER_ENTER_DELAY_MS = 120;

/** 整理回答時最多列出幾條找到的條文，其餘用「等 N 條」 */
const PENDING_ARTICLE_CHIPS = 4;

/**
 * 回答還沒有文字時的等待畫面（PLAN.md §8 第 11 步）：
 * - 找條文：送出後、還沒收到檢索結果
 * - 整理回答：已收到檢索結果（條號標籤只來自檢索結果，不是 LLM 產生的），等 LLM 開始出字
 */
export function PendingAnswer({
  articles = [],
  faqCount = 0,
  interpCount = 0,
  enterAt,
}: {
  articles?: readonly RetrievedArticle[];
  faqCount?: number;
  interpCount?: number;
  /** 送出問題的時間點（performance.now()）；有給才播進場動畫 */
  enterAt?: number;
}) {
  const found = articles.length > 0;
  const extras = [faqCount > 0 && `勞動部問答 ${faqCount} 則`, interpCount > 0 && `函釋 ${interpCount} 則`].filter(Boolean).join('、');
  const ref = useRef<HTMLLIElement>(null);
  // 等待畫面會從獨立的一則換成回答訊息裡的一則（重新掛載），依送出後經過的時間設定 delay，讓進場動畫接續播、不重播
  useLayoutEffect(() => {
    if (enterAt === undefined || ref.current === null) return;
    ref.current.style.animationDelay = `${ANSWER_ENTER_DELAY_MS - (performance.now() - enterAt)}ms`;
  }, [enterAt]);
  return (
    <li ref={ref} className={enterAt === undefined ? 'flex items-start gap-2 sm:gap-3' : 'answer-enter flex items-start gap-2 sm:gap-3'}>
      <AnswerAvatar />
      <div className="flex min-w-0 flex-1 flex-col gap-4 rounded-2xl rounded-tl-sm border border-line bg-surface px-4 py-4 sm:px-5">
        <p className="flex items-center gap-2 text-sm font-bold text-primary-strong">
          <span aria-hidden="true" className="status-pulse size-2 rounded-full bg-primary" />
          {found ? `找到 ${articles.length} 條相關條文${extras ? `，另有${extras}` : ''}，正在整理回答` : '正在找相關條文'}
        </p>
        {found && (
          <ul aria-label="找到的條文" className="flex flex-wrap gap-1.5">
            {articles.slice(0, PENDING_ARTICLE_CHIPS).map((article) => (
              <li key={articleKey(article.lawName, article.articleNo)} className="pending-chip rounded-md bg-background px-2 py-0.5 text-xs text-muted ring-1 ring-line">
                {articleLabel(article)}
              </li>
            ))}
            {articles.length > PENDING_ARTICLE_CHIPS && <li className="px-1 py-0.5 text-xs text-muted">等 {articles.length} 條</li>}
          </ul>
        )}
        <div aria-hidden="true" className="flex flex-col gap-2.5">
          <div className="skeleton h-3 w-[92%] rounded-full" />
          <div className="skeleton h-3 w-[84%] rounded-full" />
          <div className="skeleton h-3 w-[58%] rounded-full" />
        </div>
      </div>
    </li>
  );
}

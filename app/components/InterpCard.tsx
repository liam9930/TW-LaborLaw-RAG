import { interpCardId, summarizeContent } from '@/lib/cards';
import type { RetrievedInterp } from '@/lib/chat-types';

/**
 * 勞動部函釋卡片（PLAN.md §8 第 10 步）：內容只來自檢索結果，連結是資料庫裡勞動法令查詢系統的固定連結。
 * 和條文、問答卡片分開顯示，附發文字號與日期，提醒函釋之後法條若有修正以條文為準。
 */
export function InterpCard({ messageId, interp }: { messageId: string; interp: RetrievedInterp }) {
  return (
    <article
      id={interpCardId(messageId, interp.label)}
      className="scroll-mt-4 rounded-xl border border-violet-200 bg-violet-50/50 p-4 [--flash:var(--color-violet-500)] target:ring-2 target:ring-violet-500 dark:border-violet-900 dark:bg-violet-950/20"
    >
      <header className="flex flex-wrap items-baseline gap-x-2">
        <span className="rounded bg-violet-100 px-1 text-xs text-violet-900 dark:bg-violet-900/50 dark:text-violet-100">勞動部函釋 {interp.label}</span>
        <h3 className="font-bold">{interp.subject}</h3>
      </header>
      <p className="mt-1 text-xs text-muted">
        {interp.issuer}・{interp.docNo}
        {interp.issuedOn ? `・${interp.issuedOn}` : ''}
      </p>
      {interp.body !== '' && (
        <details className="mt-1 text-sm text-foreground/85">
          <summary className="cursor-pointer leading-6">{summarizeContent(interp.body)}</summary>
          <p className="mt-2 leading-6 whitespace-pre-line">{interp.body}</p>
        </details>
      )}
      <p className="mt-2 text-sm">
        <a href={interp.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-violet-700 underline underline-offset-2 dark:text-violet-400">
          勞動法令查詢系統原文 ↗
        </a>
        <span className="ml-2 text-xs text-muted">勞動部的行政解釋，不是法律條文；發文後法條若有修正，以條文為準</span>
      </p>
    </article>
  );
}

import { faqCardId, summarizeContent } from '@/lib/cards';
import type { RetrievedFaq } from '@/lib/chat-types';

/**
 * 勞動部常見問答卡片（PLAN.md §8 第 9 步）：內容只來自檢索結果，連結是資料庫裡的勞動部原頁面。
 * 和條文卡片分開顯示，標明「勞動部說明，不是法律條文」。
 */
export function FaqCard({ messageId, faq }: { messageId: string; faq: RetrievedFaq }) {
  const summary = summarizeContent(faq.answer);
  const isTruncated = summary !== faq.answer.replace(/\s*\n\s*/g, ' ').trim();

  return (
    <article
      id={faqCardId(messageId, faq.label)}
      className="scroll-mt-4 rounded-xl border border-sky-200 bg-sky-50/50 p-4 [--flash:var(--color-sky-500)] target:ring-2 target:ring-sky-500 dark:border-sky-900 dark:bg-sky-950/20"
    >
      <header className="flex flex-wrap items-baseline gap-x-2">
        <span className="rounded bg-sky-100 px-1 text-xs text-sky-900 dark:bg-sky-900/50 dark:text-sky-100">勞動部問答 {faq.label}</span>
        <h3 className="font-bold">{faq.question}</h3>
      </header>
      {isTruncated ? (
        <details className="mt-1 text-sm text-foreground/85">
          <summary className="cursor-pointer leading-6">{summary}</summary>
          <p className="mt-2 leading-6 whitespace-pre-line">{faq.answer}</p>
        </details>
      ) : (
        <p className="mt-1 text-sm leading-6 whitespace-pre-line text-foreground/85">{faq.answer}</p>
      )}
      <p className="mt-2 text-sm">
        <a href={faq.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-sky-700 underline underline-offset-2 dark:text-sky-400">
          勞動部常見問答原文 ↗
        </a>
        <span className="ml-2 text-xs text-muted">勞動部說明，不是法律條文{faq.updated ? `・更新日期 ${faq.updated}` : ''}</span>
      </p>
    </article>
  );
}

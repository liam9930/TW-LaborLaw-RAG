import { cardId, summarizeContent } from '@/lib/cards';
import type { RetrievedArticle } from '@/lib/chat-types';
import type { OfficialLink } from '@/lib/official-links';

/**
 * 引用條文卡片（PLAN.md §5.5）：內容只來自檢索結果與人工整理的勞動部連結，不由 LLM 產生。
 * 由 Chat（Client Component）渲染。
 */
export function CitationCard({ messageId, article, officialLinks }: { messageId: string; article: RetrievedArticle; officialLinks: readonly OfficialLink[] }) {
  const summary = summarizeContent(article.content);
  const isTruncated = summary !== article.content.replace(/\s*\n\s*/g, ' ').trim();

  return (
    <article id={cardId(messageId, article.lawCode, article.articleNo)} className="scroll-mt-4 rounded-xl border border-zinc-200 p-3 target:ring-2 target:ring-emerald-500 dark:border-zinc-800">
      <header className="flex flex-wrap items-baseline gap-x-2">
        <h3 className="font-medium">
          {article.lawName} 第 {article.articleNo} 條
        </h3>
        {article.chapter && <span className="text-xs text-zinc-500 dark:text-zinc-400">{article.chapter}</span>}
      </header>

      {isTruncated ? (
        <details className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">
          <summary className="cursor-pointer leading-6">{summary}</summary>
          <p className="mt-2 leading-6 whitespace-pre-line">{article.content}</p>
        </details>
      ) : (
        <p className="mt-1 text-sm leading-6 text-zinc-700 dark:text-zinc-300">{article.content}</p>
      )}

      <ul className="mt-2 flex flex-col gap-1 text-sm">
        <li>
          <a href={article.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-emerald-700 underline underline-offset-2 dark:text-emerald-400">
            法務部全國法規資料庫原文 ↗
          </a>
        </li>
        {officialLinks.map((link) => (
          <li key={link.url}>
            <a href={link.url} target="_blank" rel="noopener noreferrer" className="text-sky-700 underline underline-offset-2 dark:text-sky-400">
              勞動部說明：{link.title} ↗
            </a>
          </li>
        ))}
      </ul>
    </article>
  );
}

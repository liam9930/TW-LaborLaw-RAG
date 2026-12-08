import { wageCardId } from '@/lib/cards';
import type { WageNotice } from '@/lib/chat-types';
import { formatAmount, WAGE_STATUS_TEXT } from '@/lib/minimum-wage';

/**
 * 勞動部最低工資公告卡片（PLAN.md §8 第 14 步）：內容只來自人工整理的 data/minimum-wage.json，連到勞動部頁面。
 * 和條文、問答、函釋卡片分開顯示，標明是勞動部公告的金額、不是法律條文，並寫出生效日與核對日期。
 */
export function WageCard({ messageId, wage }: { messageId: string; wage: WageNotice }) {
  return (
    <article
      id={wageCardId(messageId, wage.label)}
      className="scroll-mt-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 [--flash:var(--color-emerald-500)] target:ring-2 target:ring-emerald-500 dark:border-emerald-900 dark:bg-emerald-950/20"
    >
      <header className="flex flex-wrap items-baseline gap-x-2">
        <span className="rounded bg-emerald-100 px-1 text-xs text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100">勞動部公告 {wage.label}</span>
        <h3 className="font-bold">
          {wage.name}（{wage.effectiveOn} 起）
        </h3>
        <span className="text-xs text-muted">{WAGE_STATUS_TEXT[wage.status]}</span>
      </header>
      <p className="mt-1 text-sm leading-6 text-foreground/85">
        每月 {formatAmount(wage.monthly)} 元・每小時 {formatAmount(wage.hourly)} 元
      </p>
      <p className="mt-1 text-xs text-muted">
        勞動部 {wage.announcedOn} 發布・本站核對日期 {wage.checkedAt}
      </p>
      <p className="mt-2 text-sm">
        <a href={wage.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-emerald-700 underline underline-offset-2 dark:text-emerald-400">
          勞動部歷年最低工資頁面 ↗
        </a>
        <span className="ml-2 text-xs text-muted">勞動部依最低工資法公告的金額，不是法律條文</span>
      </p>
    </article>
  );
}

/**
 * 回答下方固定的「下一步」（PLAN.md §8 第 8 步）。內容由程式寫死、不經過 LLM，
 * 只放一般性的指引：不寫具體縣市、不判斷個案、不放勞動部頁面以外的連結。
 */
export function NextSteps() {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-zinc-500 dark:text-zinc-400">遇到這種情況，可以怎麼做</summary>
      <ol className="mt-2 list-decimal space-y-1 pl-6 text-zinc-700 dark:text-zinc-300">
        <li>保留證據：把對話、公告、班表、薪資單截圖或存檔，留下日期與發言人。</li>
        <li>查看公司的工作規則與自己的勞動契約，確認原本怎麼寫。</li>
        <li>撥打勞動部 1955 勞工諮詢申訴專線（免付費），詢問個案怎麼處理。</li>
        <li>需要時，向所在縣市政府的勞工主管機關（勞工局、勞動局或社會局）申請勞資爭議調解或申訴。</li>
      </ol>
      <p className="mt-2 text-xs text-zinc-500">以上是一般性的做法，不是法律意見。</p>
    </details>
  );
}

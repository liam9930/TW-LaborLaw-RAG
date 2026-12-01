'use client';

/**
 * 一則訊息有好幾個問題時（lib/question-split.ts），先讓使用者選一題（2026-12-01 使用者決定）：
 * 一次只問一個主題，檢索到的條文與勞動部問答比較完整。同一件事的追問可以照原本的問題一起問。
 */
export function QuestionPicker({ questions, onPick, onAskAll, onCancel }: { questions: readonly string[]; onPick: (question: string) => void; onAskAll: () => void; onCancel: () => void }) {
  return (
    <div
      role="dialog"
      aria-label="選擇要問的問題"
      className="absolute right-0 bottom-full left-0 mb-2 flex flex-col gap-2 rounded-2xl border border-zinc-300 bg-background p-4 shadow-lg dark:border-zinc-700"
    >
      <p className="text-sm text-zinc-600 dark:text-zinc-400">這則訊息裡有 {questions.length} 個問題。一次問一題，找到的條文會比較完整。請選擇要先問哪一題（選了之後可以修改再送出）：</p>
      <ul className="flex flex-col gap-2">
        {questions.map((question) => (
          <li key={question}>
            <button
              type="button"
              onClick={() => onPick(question)}
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-left text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              {question}
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-xl px-3 py-2 text-sm text-zinc-600 dark:text-zinc-400">
          返回修改
        </button>
        <button type="button" onClick={onAskAll} className="rounded-xl border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700">
          這些是同一件事，照原本的問題一起問
        </button>
      </div>
    </div>
  );
}

'use client';

import { useRef, useState, type ChangeEvent } from 'react';
import { MAX_QUESTION_LENGTH } from '@/lib/chat-request';
import { MAX_NOTE_LENGTH, SCREENSHOT_MEDIA_TYPES } from '@/lib/screenshot';
import { compressScreenshot } from './compress-screenshot';

type State = { kind: 'idle' } | { kind: 'reading' } | { kind: 'confirm'; draft: string } | { kind: 'message'; text: string };

interface ScreenshotResponse {
  question?: string;
  reply?: string;
  error?: string;
}

const isMediaType = (type: string): boolean => (SCREENSHOT_MEDIA_TYPES as readonly string[]).includes(type);

/**
 * 截圖提問（PLAN.md §8 第 7 步）：上傳 → /api/screenshot 整理成文字 → 使用者確認或修改 → onConfirm 走原本的問答。
 * 圖片只在瀏覽器縮圖後送出一次，不保存。
 */
export function ScreenshotUpload({ note, disabled, onConfirm }: { note: string; disabled: boolean; onConfirm: (question: string) => void }) {
  const [state, setState] = useState<State>({ kind: 'idle' });
  const fileInput = useRef<HTMLInputElement>(null);

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (!isMediaType(file.type)) {
      setState({ kind: 'message', text: '只能上傳 PNG、JPG 或 WebP 圖片。' });
      return;
    }

    setState({ kind: 'reading' });
    try {
      const image = await compressScreenshot(file);
      const response = await fetch('/api/screenshot', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ image, note: note.trim().slice(0, MAX_NOTE_LENGTH) }),
      });
      const result = (await response.json().catch(() => ({}))) as ScreenshotResponse;
      if (response.status === 429) {
        setState({ kind: 'message', text: result.error ?? '短時間內上傳太多次，請稍後再試。' });
        return;
      }
      if (result.question) setState({ kind: 'confirm', draft: result.question });
      else setState({ kind: 'message', text: result.reply ?? result.error ?? '系統暫時無法讀取截圖，請稍後再試。' });
    } catch {
      setState({ kind: 'message', text: '系統暫時無法讀取截圖，請稍後再試。' });
    }
  }

  function confirm() {
    if (state.kind !== 'confirm' || state.draft.trim() === '' || disabled) return;
    onConfirm(state.draft.trim());
    setState({ kind: 'idle' });
  }

  return (
    <>
      <input ref={fileInput} type="file" accept={SCREENSHOT_MEDIA_TYPES.join(',')} onChange={(event) => void handleFile(event)} className="hidden" aria-hidden="true" tabIndex={-1} />
      <button
        type="button"
        onClick={() => fileInput.current?.click()}
        disabled={disabled || state.kind === 'reading'}
        aria-label={state.kind === 'reading' ? '正在整理截圖' : '上傳截圖提問'}
        data-tour="screenshot"
        title="上傳截圖提問，例如和主管的對話、公司公告；輸入框裡的文字會當作補充說明"
        className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-2.5 text-sm text-primary-strong hover:bg-background disabled:opacity-40"
      >
        {state.kind === 'reading' ? (
          <span className="size-5 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <circle cx="9" cy="9" r="2" />
            <path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" />
          </svg>
        )}
        <span className="hidden sm:inline" aria-hidden="true">
          {state.kind === 'reading' ? '整理中…' : '傳截圖'}
        </span>
      </button>

      {state.kind !== 'idle' && state.kind !== 'reading' && (
        <div role="dialog" aria-label="截圖整理結果" className="absolute right-0 bottom-full left-0 z-20 mb-2 flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4 shadow-lg">
          {state.kind === 'confirm' ? (
            <>
              <label htmlFor="screenshot-question" className="text-sm text-muted">
                系統從截圖整理出下面的問題，請確認或修改後再提問：
              </label>
              <textarea
                id="screenshot-question"
                value={state.draft}
                onChange={(event) => setState({ kind: 'confirm', draft: event.currentTarget.value })}
                maxLength={MAX_QUESTION_LENGTH}
                rows={4}
                className="rounded-xl border border-line bg-background px-3 py-2"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setState({ kind: 'idle' })} className="min-h-11 rounded-xl px-3 text-sm text-muted">
                  取消
                </button>
                <button
                  type="button"
                  onClick={confirm}
                  disabled={disabled || state.draft.trim() === ''}
                  className="min-h-11 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary disabled:opacity-40"
                >
                  用這段文字提問
                </button>
              </div>
            </>
          ) : (
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm">{state.text}</p>
              <button type="button" onClick={() => setState({ kind: 'idle' })} className="shrink-0 text-sm text-muted">
                關閉
              </button>
            </div>
          )}
          <p className="text-xs text-muted">截圖只用來整理問題，不會保存。上傳前請先遮住姓名、電話等個人資料。</p>
        </div>
      )}
    </>
  );
}

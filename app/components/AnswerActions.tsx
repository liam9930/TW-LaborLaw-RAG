'use client';

import { useEffect, useRef, useState } from 'react';
import { CheckIcon, CopyIcon, RetryIcon } from './icons';

/** 還沒出字就停止的回答：一行說明，最後一則旁邊加「重新回答」（DESIGN_SYSTEM 8.3.1） */
export function StoppedNotice({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="text-sm text-muted">已停止回答</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="min-h-11 rounded-xl border border-line px-3 text-sm text-primary-strong">
          重新回答
        </button>
      )}
    </div>
  );
}

/** 「已複製」顯示多久 */
const COPIED_MS = 2000;

/**
 * 回答下方的操作列（2026-12-03）：複製回答（含依據清單，lib/answer-copy.ts）；停止的回答另外顯示「已停止」與重新回答。
 */
export function AnswerActions({ copyText, stopped, onRetry }: { copyText: string; stopped: boolean; onRetry?: () => void }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(copyText);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopyState('idle'), COPIED_MS);
  }

  return (
    <div className="-mx-2.5 flex flex-wrap items-center gap-1">
      {stopped && <p className="px-2.5 text-sm text-muted">已停止回答</p>}
      {stopped && onRetry && (
        <button type="button" onClick={onRetry} className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl px-2.5 text-sm text-primary-strong hover:bg-background">
          <RetryIcon />
          重新回答
        </button>
      )}
      <button
        type="button"
        data-tour="copy"
        onClick={() => void copy()}
        className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl px-2.5 text-sm text-primary-strong hover:bg-background"
      >
        {copyState === 'copied' ? <CheckIcon /> : <CopyIcon />}
        <span aria-live="polite">{copyState === 'copied' ? '已複製' : copyState === 'failed' ? '無法複製' : '複製回答'}</span>
      </button>
    </div>
  );
}

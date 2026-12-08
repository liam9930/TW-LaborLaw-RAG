import type { LanguageModelUsage } from 'ai';

/** 一次提問的用量紀錄（PLAN.md §5.4）。只記數字，不記錄使用者的問題內容。 */
export interface ChatUsageLog {
  kind: 'llm' | 'direct' | 'screenshot';
  reason?: string;
  model?: string;
  articleCount: number;
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  totalTokens?: number;
  finishReason?: string;
  durationMs: number;
  /** 各階段耗時（毫秒），例如 rateLimit、embed、search、cache；見 lib/stage-timer.ts */
  stagesMs?: Record<string, number>;
  /** 從收到請求到 LLM 送出第一個字（毫秒） */
  firstTokenMs?: number;
}

export function usageFields(usage: LanguageModelUsage): Pick<ChatUsageLog, 'inputTokens' | 'outputTokens' | 'reasoningTokens' | 'totalTokens'> {
  return {
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    reasoningTokens: usage.outputTokenDetails.reasoningTokens,
    totalTokens: usage.totalTokens,
  };
}

/** 寫進 server log（一行 JSON，方便之後用 grep / jq 統計）。 */
export function logChatUsage(entry: ChatUsageLog): void {
  console.info(JSON.stringify({ event: 'chat_usage', ...entry }));
}

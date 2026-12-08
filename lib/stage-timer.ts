/**
 * 一次提問各階段的耗時（毫秒），寫進 chat_usage log，用來找出第一個字出現前慢在哪裡。
 * mark(stage) 記下「從上一次 mark（或開始）到現在」的時間；同一個階段 mark 兩次（例如追問時重新檢索）會累加。
 * 純函式：時間來源可以注入，方便測試。
 */
export interface StageTimer {
  mark(stage: string): void;
  /** 各階段耗時，四捨五入到整數毫秒，依第一次 mark 的順序 */
  stages(): Record<string, number>;
  /** 從開始到現在的總時間（整數毫秒） */
  elapsed(): number;
}

export function createStageTimer(now: () => number = () => performance.now()): StageTimer {
  const startedAt = now();
  let last = startedAt;
  const durations = new Map<string, number>();
  return {
    mark(stage) {
      const current = now();
      durations.set(stage, (durations.get(stage) ?? 0) + (current - last));
      last = current;
    },
    stages() {
      return Object.fromEntries([...durations].map(([stage, ms]) => [stage, Math.round(ms)]));
    },
    elapsed() {
      return Math.round(now() - startedAt);
    },
  };
}

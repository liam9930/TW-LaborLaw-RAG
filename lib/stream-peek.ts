/**
 * 先讀串流開頭，看還沒出字前是不是就出錯（例如 Gemini 超過花費上限），讓 Route Handler 決定要不要改成直接回覆。
 * 純函式：只處理 ReadableStream，不依賴 AI SDK、網路或資料庫。
 */

export interface PeekResult<T> {
  /** 第一個 text-delta 之前遇到的錯誤；沒有就是 null */
  errorBeforeText: unknown;
  /** 完整的串流（已讀的事件也會重新送出）；不用時記得 cancel */
  stream: ReadableStream<T>;
}

export async function peekBeforeText<T extends { type: string }>(source: ReadableStream<T>): Promise<PeekResult<T>> {
  const reader = source.getReader();
  const buffered: T[] = [];
  let errorBeforeText: unknown = null;
  let done = false;
  for (;;) {
    const result = await reader.read();
    if (result.done) {
      done = true;
      break;
    }
    buffered.push(result.value);
    if (result.value.type === 'text-delta') break;
    if (result.value.type === 'error') {
      errorBeforeText = 'error' in result.value ? result.value.error : result.value;
      break;
    }
  }

  const stream = new ReadableStream<T>({
    start(controller) {
      for (const part of buffered) controller.enqueue(part);
      if (done) controller.close();
    },
    async pull(controller) {
      const result = await reader.read();
      if (result.done) controller.close();
      else controller.enqueue(result.value);
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
  return { errorBeforeText, stream };
}

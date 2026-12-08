import { describe, expect, it } from 'vitest';
import { peekBeforeText } from '@/lib/stream-peek';

type Part = { type: 'start' } | { type: 'text-delta'; text: string } | { type: 'error'; error: unknown } | { type: 'finish' };

const streamOf = (parts: Part[]) =>
  new ReadableStream<Part>({
    start(controller) {
      for (const part of parts) controller.enqueue(part);
      controller.close();
    },
  });

async function collect<T>(stream: ReadableStream<T>): Promise<T[]> {
  const parts: T[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return parts;
    parts.push(value);
  }
}

describe('peekBeforeText', () => {
  it('先出字：沒有錯誤，串流完整保留', async () => {
    const parts: Part[] = [{ type: 'start' }, { type: 'text-delta', text: '依' }, { type: 'text-delta', text: '勞基法' }, { type: 'finish' }];
    const { errorBeforeText, stream } = await peekBeforeText(streamOf(parts));
    expect(errorBeforeText).toBeNull();
    expect(await collect(stream)).toEqual(parts);
  });

  it('出字前就出錯：回傳錯誤，串流仍包含錯誤事件', async () => {
    const error = new Error('spending cap');
    const parts: Part[] = [{ type: 'start' }, { type: 'error', error }, { type: 'finish' }];
    const result = await peekBeforeText(streamOf(parts));
    expect(result.errorBeforeText).toBe(error);
    expect(await collect(result.stream)).toEqual(parts);
  });

  it('出字之後才出錯：不算出字前的錯誤', async () => {
    const parts: Part[] = [
      { type: 'text-delta', text: '依' },
      { type: 'error', error: new Error('x') },
    ];
    const { errorBeforeText, stream } = await peekBeforeText(streamOf(parts));
    expect(errorBeforeText).toBeNull();
    expect(await collect(stream)).toEqual(parts);
  });

  it('沒有任何文字就結束：沒有錯誤，串流照樣結束', async () => {
    const parts: Part[] = [{ type: 'start' }, { type: 'finish' }];
    const { errorBeforeText, stream } = await peekBeforeText(streamOf(parts));
    expect(errorBeforeText).toBeNull();
    expect(await collect(stream)).toEqual(parts);
  });

  it('不用的串流可以取消，會一併取消來源', async () => {
    let cancelled = false;
    const source = new ReadableStream<Part>({
      start(controller) {
        controller.enqueue({ type: 'error', error: new Error('x') });
      },
      cancel() {
        cancelled = true;
      },
    });
    const { stream } = await peekBeforeText(source);
    await stream.cancel();
    expect(cancelled).toBe(true);
  });
});

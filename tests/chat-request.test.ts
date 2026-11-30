import { describe, expect, it } from 'vitest';
import { extractHistory, extractQuestion, isLongQuestion, LONG_QUESTION_LENGTH, MAX_HISTORY_MESSAGE_LENGTH, MAX_QUESTION_LENGTH } from '@/lib/chat-request';

const userMessage = (...texts: string[]) => ({ id: 'u1', role: 'user', parts: texts.map((text) => ({ type: 'text', text })) });

describe('extractQuestion', () => {
  it('取最後一則使用者訊息的文字', () => {
    const body = { messages: [userMessage('舊問題'), { id: 'a1', role: 'assistant', parts: [] }, userMessage('  特休有幾天  ')] };
    expect(extractQuestion(body)).toEqual({ ok: true, question: '特休有幾天' });
  });

  it('忽略非文字的 part', () => {
    const body = {
      messages: [
        {
          id: 'u1',
          role: 'user',
          parts: [
            { type: 'file', url: 'x' },
            { type: 'text', text: '加班' },
          ],
        },
      ],
    };
    expect(extractQuestion(body)).toEqual({ ok: true, question: '加班' });
  });

  it.each([
    [null, '缺少 messages'],
    [{ messages: [] }, '最後一則必須是使用者訊息'],
    [{ messages: [{ id: 'a1', role: 'assistant', parts: [] }] }, '最後一則必須是使用者訊息'],
    [{ messages: [userMessage('   ')] }, '請輸入問題'],
    [{ messages: [userMessage('字'.repeat(MAX_QUESTION_LENGTH + 1))] }, '問題太長了'],
  ])('格式不符時回傳錯誤：%j', (body, error) => {
    const result = extractQuestion(body);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain(error);
  });
});

const assistantMessage = (text: string) => ({
  id: 'a',
  role: 'assistant',
  parts: [
    { type: 'data-articles', data: {} },
    { type: 'text', text },
  ],
});

describe('extractHistory', () => {
  it('不含這一輪的問題，只保留文字', () => {
    const body = { messages: [userMessage('特休幾天'), assistantMessage('七天（勞基法第 38 條）'), userMessage('那沒休完呢')] };
    expect(extractHistory(body)).toEqual([
      { role: 'user', content: '特休幾天' },
      { role: 'assistant', content: '七天（勞基法第 38 條）' },
    ]);
  });

  it('只保留最近 3 輪，且從使用者訊息開始', () => {
    const turns = [1, 2, 3, 4, 5].flatMap((n) => [userMessage(`問${n}`), assistantMessage(`答${n}`)]);
    const history = extractHistory({ messages: [assistantMessage('開場'), ...turns, userMessage('現在')] });
    expect(history.map((m) => m.content)).toEqual(['問3', '答3', '問4', '答4', '問5', '答5']);
  });

  it('過長的訊息截斷；空白或格式不符的訊息略過', () => {
    const long = '字'.repeat(MAX_HISTORY_MESSAGE_LENGTH + 10);
    const history = extractHistory({ messages: [userMessage(long), { role: 'system', parts: [] }, assistantMessage('  '), 'x', userMessage('現在')] });
    expect(history).toEqual([{ role: 'user', content: `${'字'.repeat(MAX_HISTORY_MESSAGE_LENGTH)}…` }]);
  });

  it('沒有歷史或格式不符時回傳空陣列', () => {
    expect(extractHistory({ messages: [userMessage('第一題')] })).toEqual([]);
    expect(extractHistory(null)).toEqual([]);
  });
});

describe('isLongQuestion', () => {
  it('超過 LONG_QUESTION_LENGTH 字才算長問題，前後空白不算', () => {
    expect(isLongQuestion('字'.repeat(LONG_QUESTION_LENGTH))).toBe(false);
    expect(isLongQuestion(`  ${'字'.repeat(LONG_QUESTION_LENGTH)}  `)).toBe(false);
    expect(isLongQuestion('字'.repeat(LONG_QUESTION_LENGTH + 1))).toBe(true);
  });
});

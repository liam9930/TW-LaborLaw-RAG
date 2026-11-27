import { describe, expect, it } from 'vitest';
import { extractQuestion, MAX_QUESTION_LENGTH } from '@/lib/chat-request';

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

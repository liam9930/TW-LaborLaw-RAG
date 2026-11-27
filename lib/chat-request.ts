/** 問題長度上限：避免過長的輸入浪費 token。 */
export const MAX_QUESTION_LENGTH = 500;

export type QuestionResult = { ok: true; question: string } | { ok: false; error: string };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/**
 * 從 useChat 送來的 body 取出最後一則使用者訊息的文字。
 * 第 3 步只用最後一則訊息；多輪對話保留最近 N 輪是第 5 步（PLAN.md §5.4）。
 */
export function extractQuestion(body: unknown): QuestionResult {
  if (!isRecord(body) || !Array.isArray(body.messages)) return { ok: false, error: '請求格式不符：缺少 messages' };
  const last: unknown = body.messages.at(-1);
  if (!isRecord(last) || last.role !== 'user' || !Array.isArray(last.parts)) return { ok: false, error: '請求格式不符：最後一則必須是使用者訊息' };

  const question = last.parts
    .filter((part): part is { type: 'text'; text: string } => isRecord(part) && part.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text)
    .join('\n')
    .trim();
  if (question === '') return { ok: false, error: '請輸入問題' };
  if (question.length > MAX_QUESTION_LENGTH) return { ok: false, error: `問題太長了，請在 ${MAX_QUESTION_LENGTH} 字以內` };
  return { ok: true, question };
}

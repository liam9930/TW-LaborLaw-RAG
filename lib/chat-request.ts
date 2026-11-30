/** 問題長度上限：避免過長的輸入浪費 token。 */
export const MAX_QUESTION_LENGTH = 500;

/**
 * 問題字數超過這個數字算「描述情況的長問題」：回答改用 3.8 Flash、prompt 加上逐一說明的提醒（PLAN.md §8 第 7 步）。
 * 2026-11-30 回答評測：門檻 50 時，剛好 50 字的兩題情境題交給 Flash-Lite 都整題拒答，改成 40。
 * 評測集的口語版問題只有 4% 超過 40 字，勞動部原問法是 35%；截圖整理出的問題通常超過 80 字。
 */
export const LONG_QUESTION_LENGTH = 40;

export function isLongQuestion(question: string): boolean {
  return question.trim().length > LONG_QUESTION_LENGTH;
}

export type QuestionResult = { ok: true; question: string } | { ok: false; error: string };

/** 多輪對話只保留最近幾輪（PLAN.md §5.4）；一輪 = 一則使用者訊息 + 一則回答。 */
export const MAX_HISTORY_TURNS = 3;
/** 歷史訊息每則最多保留的字數，避免舊回答佔用太多 token。 */
export const MAX_HISTORY_MESSAGE_LENGTH = 600;

export interface HistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** 從 useChat 送來的 body 取出最後一則使用者訊息的文字（這一輪的問題）。 */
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

const textOf = (message: Record<string, unknown>): string =>
  Array.isArray(message.parts)
    ? message.parts
        .filter((part): part is { type: 'text'; text: string } => isRecord(part) && part.type === 'text' && typeof part.text === 'string')
        .map((part) => part.text)
        .join('\n')
        .trim()
    : '';

/**
 * 這一輪問題之前的對話（最近 MAX_HISTORY_TURNS 輪），送給 LLM 當上下文。
 * 只保留文字，舊回合的條文不重送；每則過長時截斷。格式不符的訊息直接略過。
 */
export function extractHistory(body: unknown): HistoryMessage[] {
  if (!isRecord(body) || !Array.isArray(body.messages)) return [];
  const history: HistoryMessage[] = [];
  for (const message of body.messages.slice(0, -1)) {
    if (!isRecord(message) || (message.role !== 'user' && message.role !== 'assistant')) continue;
    const text = textOf(message);
    if (text === '') continue;
    history.push({ role: message.role, content: text.length > MAX_HISTORY_MESSAGE_LENGTH ? `${text.slice(0, MAX_HISTORY_MESSAGE_LENGTH)}…` : text });
  }
  // 從最近的一則使用者訊息往回取 MAX_HISTORY_TURNS 輪，確保第一則是使用者訊息
  const userIndexes = history.flatMap((message, index) => (message.role === 'user' ? [index] : []));
  const start = userIndexes.at(-MAX_HISTORY_TURNS) ?? userIndexes[0];
  return start === undefined ? [] : history.slice(start);
}

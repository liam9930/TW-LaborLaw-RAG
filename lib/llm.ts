import { google, type GoogleLanguageModelOptions } from '@ai-sdk/google';
import { isLongQuestion } from '@/lib/chat-request';

/** 回答用的模型（PLAN.md §9）：先用 Flash-Lite，品質不夠再換 3.8 Flash。換模型要先跟使用者確認。 */
export const CHAT_MODEL = 'gemini-3.5-flash-lite';

/** 描述情況的長問題改用的模型（2026-11-30 使用者決定）：Flash-Lite 常只回答最後一個問句，沒把條文套用到前面描述的做法。 */
export const LONG_QUESTION_MODEL = 'gemini-3.8-flash';

/** 依問題長度選回答的模型：短問題用 Flash-Lite，描述情況的長問題用 3.8 Flash。 */
export function chooseChatModel(question: string): ChatModelId {
  return isLongQuestion(question) ? LONG_QUESTION_MODEL : CHAT_MODEL;
}

/** 截圖整理成問題用的模型（PLAN.md §8 第 7 步，2026-11-30 使用者決定先用 Flash-Lite，用評測決定要不要換）。 */
export const SCREENSHOT_MODEL = 'gemini-3.5-flash-lite';

/** 回答評測要比較的候選模型（PLAN.md §6.1）。 */
export const CANDIDATE_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'] as const;
export type ChatModelId = (typeof CANDIDATE_MODELS)[number];

/** 輸出長度上限（PLAN.md §5.4）；system prompt 要求 300 字以內，留一些空間。 */
export const MAX_OUTPUT_TOKENS = 1024;

/** 思考強度先用各模型的最低檔位（PLAN.md §5.4）：Flash-Lite 有 minimal，3.8 Flash 最低是 low。 */
const THINKING_LEVEL: Record<ChatModelId, NonNullable<GoogleLanguageModelOptions['thinkingConfig']>['thinkingLevel']> = {
  'gemini-3.5-flash-lite': 'minimal',
  'gemini-3.8-flash': 'low',
};

/** streamText / generateText 共用的模型設定，金鑰從 GOOGLE_GENERATIVE_AI_API_KEY 讀取。 */
export function chatModelSettings(modelId: ChatModelId = CHAT_MODEL) {
  return {
    model: google(modelId),
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    temperature: 0,
    providerOptions: {
      google: { thinkingConfig: { thinkingLevel: THINKING_LEVEL[modelId], includeThoughts: false } } satisfies GoogleLanguageModelOptions,
    },
  };
}

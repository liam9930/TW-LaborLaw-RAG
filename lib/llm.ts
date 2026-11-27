import { google, type GoogleLanguageModelOptions } from '@ai-sdk/google';

/** 回答用的模型（PLAN.md §9）：先用 Flash-Lite，品質不夠再換 3.8 Flash。換模型要先跟使用者確認。 */
export const CHAT_MODEL = 'gemini-3.5-flash-lite';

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

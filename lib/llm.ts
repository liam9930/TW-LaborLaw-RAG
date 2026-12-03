import { google, type GoogleLanguageModelOptions } from '@ai-sdk/google';

/**
 * 回答用的模型（PLAN.md §9）。換模型要先跟使用者確認。
 * 2026-12-01 使用者決定全部改用 3.8 Flash（原本短問題用 Flash-Lite）：Flash-Lite 在問題用詞和條文不同時
 * （例如「員工不來上班」對「曠工」）常整題回答查不到，評測誤拒 11.9%，老闆角度的題目 14%；3.8 Flash 都是 0%。
 */
export const CHAT_MODEL = 'gemini-3.8-flash';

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

/**
 * 回答內容正確性的評審（只在評測使用，PLAN.md §6.1）：2026-12-03 使用者決定用 3.8 Flash、思考檔位調到 high。
 * 和回答同一個模型，評自己可能偏寬，所以要人工抽查評分是否合理。
 */
export const JUDGE_MODEL: ChatModelId = 'gemini-3.8-flash';

export function judgeModelSettings() {
  return {
    model: google(JUDGE_MODEL),
    // 思考 token 也算在上限內；4096 時有 1 題思考用掉 3,933 個 token，輸出被截斷（2026-12-03）
    maxOutputTokens: 8192,
    temperature: 0,
    providerOptions: {
      google: { thinkingConfig: { thinkingLevel: 'high', includeThoughts: false } } satisfies GoogleLanguageModelOptions,
    },
  };
}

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

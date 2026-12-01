import { describe, expect, it } from 'vitest';
import { CANDIDATE_MODELS, CHAT_MODEL, chatModelSettings } from '@/lib/llm';

describe('CHAT_MODEL', () => {
  it('回答一律用 3.8 Flash（2026-12-01 使用者決定），而且是候選模型之一', () => {
    expect(CHAT_MODEL).toBe('gemini-3.8-flash');
    expect(CANDIDATE_MODELS).toContain(CHAT_MODEL);
  });

  it('預設設定用線上模型、溫度 0', () => {
    expect(chatModelSettings()).toMatchObject({ temperature: 0, maxOutputTokens: 1024 });
    expect(chatModelSettings().providerOptions.google.thinkingConfig.thinkingLevel).toBe('low');
  });
});

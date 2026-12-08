import { describe, expect, it } from 'vitest';
import { CANDIDATE_MODELS, CHAT_MODEL, chatModelSettings, parseMaxOutputTokens, parseThinkingLevel } from '@/lib/llm';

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

describe('思考檔位（評測比較用）', () => {
  it('指定檔位時覆蓋預設，其他設定不變', () => {
    const settings = chatModelSettings(CHAT_MODEL, { thinkingLevel: 'medium' });
    expect(settings.providerOptions.google.thinkingConfig.thinkingLevel).toBe('medium');
    expect(settings).toMatchObject({ temperature: 0, maxOutputTokens: 1024 });
  });

  it('指定輸出上限時覆蓋預設的 1024', () => {
    expect(chatModelSettings(CHAT_MODEL, { thinkingLevel: 'medium', maxOutputTokens: 4096 }).maxOutputTokens).toBe(4096);
  });

  it('parseMaxOutputTokens：沒設定回傳 undefined，正整數原樣回傳，其他值報錯', () => {
    expect(parseMaxOutputTokens(undefined)).toBeUndefined();
    expect(parseMaxOutputTokens('4096')).toBe(4096);
    expect(() => parseMaxOutputTokens('0')).toThrow('輸出上限要是正整數');
    expect(() => parseMaxOutputTokens('1.5')).toThrow('輸出上限要是正整數');
  });

  it('沒指定時 Flash-Lite 用 minimal', () => {
    expect(chatModelSettings('gemini-3.5-flash-lite').providerOptions.google.thinkingConfig.thinkingLevel).toBe('minimal');
  });

  it('parseThinkingLevel：沒設定回傳 undefined，合法值原樣回傳，其他值報錯', () => {
    expect(parseThinkingLevel(undefined)).toBeUndefined();
    expect(parseThinkingLevel('')).toBeUndefined();
    expect(parseThinkingLevel('medium')).toBe('medium');
    expect(parseThinkingLevel('high')).toBe('high');
    expect(() => parseThinkingLevel('max')).toThrow('思考檔位只能是');
  });
});

import { describe, expect, it } from 'vitest';
import { LONG_QUESTION_LENGTH } from '@/lib/chat-request';
import { CHAT_MODEL, chooseChatModel, LONG_QUESTION_MODEL } from '@/lib/llm';

describe('chooseChatModel', () => {
  it('短問題用 Flash-Lite', () => {
    expect(chooseChatModel('加班費怎麼算')).toBe(CHAT_MODEL);
    expect(chooseChatModel('字'.repeat(LONG_QUESTION_LENGTH))).toBe(CHAT_MODEL);
  });

  it('超過長度門檻的問題用 3.8 Flash', () => {
    expect(chooseChatModel('字'.repeat(LONG_QUESTION_LENGTH + 1))).toBe(LONG_QUESTION_MODEL);
    expect(
      chooseChatModel(
        '公司人資在群組佈達出缺勤與績效晉升掛鉤，並提到單位健康率不佳、平均一年病假2.5天，表示若病假降不下來，有可能要求每次請病假都要提供證明。這樣公司可以規定每次請病假都要提供證明嗎？',
      ),
    ).toBe(LONG_QUESTION_MODEL);
  });

  it('前後空白不算字數', () => {
    expect(chooseChatModel(`  ${'字'.repeat(LONG_QUESTION_LENGTH)}  `)).toBe(CHAT_MODEL);
  });
});

import { describe, expect, it } from 'vitest';
import { buildJudgePrompt, buildJudgeSystemPrompt, MAX_REFERENCE_LENGTH, parseJudgment, summarizeJudgments, type Judgment } from '@/lib/judge';

describe('buildJudgeSystemPrompt', () => {
  it('說明四種評等與只輸出 JSON', () => {
    const system = buildJudgeSystemPrompt();
    for (const verdict of ['correct', 'partial', 'incorrect', 'refused']) expect(system).toContain(verdict);
    expect(system).toContain('只輸出一個 JSON 物件');
  });
});

describe('buildJudgePrompt', () => {
  it('帶入問題、官方答案與回答', () => {
    expect(buildJudgePrompt({ question: 'Q', reference: 'R', answer: 'A' })).toBe('問題：\nQ\n\n勞動部官方答案：\nR\n\n網站的回答：\nA');
  });

  it('官方答案太長時截斷', () => {
    const prompt = buildJudgePrompt({ question: 'Q', reference: '字'.repeat(MAX_REFERENCE_LENGTH + 10), answer: 'A' });
    expect(prompt).toContain('…（以下省略）');
    expect(prompt).not.toContain('字'.repeat(MAX_REFERENCE_LENGTH + 1));
  });
});

describe('parseJudgment', () => {
  it('解析 JSON，允許程式碼圍欄', () => {
    expect(parseJudgment('```json\n{"verdict":"partial","errors":[],"missing":["例外"],"reason":"漏掉例外"}\n```')).toEqual({ verdict: 'partial', errors: [], missing: ['例外'], reason: '漏掉例外' });
  });

  it('缺欄位時補預設值', () => {
    expect(parseJudgment('{"verdict":"correct"}')).toEqual({ verdict: 'correct', errors: [], missing: [], reason: '' });
  });

  it('評等不認得或不是 JSON 時回傳 null', () => {
    expect(parseJudgment('{"verdict":"good"}')).toBeNull();
    expect(parseJudgment('沒有 JSON')).toBeNull();
    expect(parseJudgment('{壞掉的 JSON}')).toBeNull();
  });
});

describe('summarizeJudgments', () => {
  const judgment = (verdict: Judgment['verdict'], errors: string[] = []): Judgment => ({ verdict, errors, missing: [], reason: '' });

  it('算各評等比例與有錯誤陳述的比例，無法解析的另計', () => {
    expect(summarizeJudgments([judgment('correct'), judgment('partial'), judgment('incorrect', ['錯']), judgment('correct'), null])).toEqual({
      count: 4,
      rates: { correct: 0.5, partial: 0.25, incorrect: 0.25, refused: 0 },
      withErrorsRate: 0.25,
      unparsed: 1,
    });
  });

  it('沒有資料時比例為 null', () => {
    expect(summarizeJudgments([])).toEqual({ count: 0, rates: { correct: null, partial: null, incorrect: null, refused: null }, withErrorsRate: null, unparsed: 0 });
  });
});

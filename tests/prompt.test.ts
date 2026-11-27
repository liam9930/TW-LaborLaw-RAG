import { describe, expect, it } from 'vitest';
import { buildSystemPrompt, buildUserPrompt, formatArticle, formatArticleReply, NOT_FOUND_PHRASE, NOT_FOUND_REPLY, type PromptArticle } from '@/lib/prompt';
import { selectRelevant } from '@/lib/relevance';

const article32: PromptArticle = { lawName: '勞動基準法', articleNo: '32', chapter: '第 四 章 工作時間、休息、休假', content: '雇主有使勞工在正常工作時間以外工作之必要者…' };
const article9_1: PromptArticle = { lawName: '勞工請假規則', articleNo: '9-1', chapter: null, content: '雇主不得因勞工請普通傷病假…' };

describe('buildSystemPrompt', () => {
  const prompt = buildSystemPrompt();

  it('包含兩條硬規則：只根據條文、每一句標條號，查不到就說查不到', () => {
    expect(prompt).toContain('只根據提供的條文回答');
    expect(prompt).toContain('每一句都要在句尾');
    expect(prompt).toContain('（勞基法第 32 條）');
    expect(prompt).toContain(NOT_FOUND_PHRASE);
  });

  it('列出每部法規引用時的簡稱', () => {
    expect(prompt).toContain('勞動基準法：寫成「勞基法」');
    expect(prompt).toContain('勞工請假規則：寫成「勞工請假規則」');
  });
});

describe('formatArticle / buildUserPrompt', () => {
  it('條文標頭帶法規名、條號與章節', () => {
    expect(formatArticle(article32)).toBe('[勞動基準法 第 32 條]（第 四 章 工作時間、休息、休假）\n雇主有使勞工在正常工作時間以外工作之必要者…');
    expect(formatArticle(article9_1)).toBe('[勞工請假規則 第 9-1 條]\n雇主不得因勞工請普通傷病假…');
  });

  it('使用者訊息包含所有條文與問題', () => {
    const prompt = buildUserPrompt('  可以拒絕加班嗎 ', [article32, article9_1]);
    expect(prompt).toMatch(/^條文：\n\[勞動基準法 第 32 條\]/);
    expect(prompt).toContain('[勞工請假規則 第 9-1 條]');
    expect(prompt.endsWith('問題：\n可以拒絕加班嗎')).toBe(true);
  });
});

describe('formatArticleReply', () => {
  it('直接回覆條文原文', () => {
    expect(formatArticleReply([article9_1])).toBe('勞工請假規則 第 9-1 條\n雇主不得因勞工請普通傷病假…');
  });
});

describe('NOT_FOUND_REPLY', () => {
  it('以拒答字句開頭，並說明收錄範圍', () => {
    expect(NOT_FOUND_REPLY.startsWith(NOT_FOUND_PHRASE)).toBe(true);
    expect(NOT_FOUND_REPLY).toContain('《勞動基準法》、《勞工請假規則》');
  });
});

describe('selectRelevant', () => {
  const results = [
    { id: 'a', similarity: 0.5 },
    { id: 'b', similarity: 0.8 },
    { id: 'c', similarity: 0.3 },
    { id: 'd', similarity: 0.7 },
  ];

  it('去掉分數過低的，依分數排序後取前 limit 筆', () => {
    expect(selectRelevant(results, { minSimilarity: 0.4, limit: 2 }).map((r) => r.id)).toEqual(['b', 'd']);
  });

  it('全部都過低時回傳空陣列（查不到）', () => {
    expect(selectRelevant(results, { minSimilarity: 0.9, limit: 5 })).toEqual([]);
  });
});

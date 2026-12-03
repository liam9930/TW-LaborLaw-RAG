import { describe, expect, it } from 'vitest';
import { buildRewritePrompt, buildRewriteSystemPrompt, extractLawNames, MAX_REWRITE_LENGTH, parseRewrite } from '@/lib/query-rewrite';

describe('buildRewriteSystemPrompt', () => {
  it('列出收錄的法規、要求不要回答與不寫條號', () => {
    const system = buildRewriteSystemPrompt();
    expect(system).toContain('勞動基準法');
    expect(system).toContain('勞工退休金條例');
    expect(system).toContain('不要回答問題');
    expect(system).toContain('不要寫條號');
  });
});

describe('buildRewritePrompt', () => {
  it('帶入問題', () => {
    expect(buildRewritePrompt('老闆可以叫我加班嗎')).toBe('問題：\n老闆可以叫我加班嗎');
  });
});

describe('parseRewrite', () => {
  it('取第一行有內容的文字，去掉前綴與引號', () => {
    expect(parseRewrite('\n查詢：「勞動基準法 延長工作時間 勞工同意」\n說明：……')).toBe('勞動基準法 延長工作時間 勞工同意');
  });

  it('沒有內容時回傳 null', () => {
    expect(parseRewrite('  \n ')).toBeNull();
    expect(parseRewrite('「」')).toBeNull();
  });

  it('超過長度上限就截斷', () => {
    expect(parseRewrite('字'.repeat(MAX_REWRITE_LENGTH + 20))).toHaveLength(MAX_REWRITE_LENGTH);
  });
});

describe('extractLawNames', () => {
  it('依出現順序列出法規全名，簡稱轉成全名、不重複', () => {
    expect(extractLawNames('勞動基準法施行細則 勞退條例 勞動基準法 特別休假 勞基法')).toEqual(['勞動基準法施行細則', '勞工退休金條例', '勞動基準法']);
  });

  it('沒有法規名稱時回傳空陣列', () => {
    expect(extractLawNames('延長工作時間 加班費')).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { parseArticleOnlyQuery } from '@/lib/article-ref';
import { findCitations } from '@/lib/citations';
import { LAWS } from '@/lib/laws';
import {
  ANSWER_REMINDER,
  buildSystemPrompt,
  buildUserPrompt,
  formatAmbiguousArticleReply,
  formatArticle,
  formatArticleReply,
  NOT_FOUND_PHRASE,
  NOT_FOUND_REPLY,
  type PromptArticle,
} from '@/lib/prompt';

const article32: PromptArticle = { lawName: '勞動基準法', articleNo: '32', chapter: '第 四 章 工作時間、休息、休假', content: '雇主有使勞工在正常工作時間以外工作之必要者…' };
const article9_1: PromptArticle = { lawName: '勞工請假規則', articleNo: '9-1', chapter: null, content: '雇主不得因勞工請普通傷病假…' };

describe('buildSystemPrompt', () => {
  const prompt = buildSystemPrompt();

  it('包含兩條硬規則：只根據條文、每一句標條號，查不到就說查不到', () => {
    expect(prompt).toContain('只根據提供的條文、勞動部問答、勞動部函釋與勞動部最低工資公告回答');
    expect(prompt).toContain('每一句都要在句尾');
    expect(prompt).toContain('（勞基法第 32 條）');
    expect(prompt).toContain(NOT_FOUND_PHRASE);
  });

  it('勞動部函釋要分開標示、不寫發文字號、發文後修法時以條文為準', () => {
    expect(prompt).toContain('（勞動部函釋 A）');
    expect(prompt).toContain('不要寫出發文字號');
    expect(prompt).toContain('函釋發文後法條可能已修正');
    expect(prompt).toContain('不能只引用函釋、不引用它的相關條文');
  });

  it('勞動部問答要分開標示、不能寫成法律規定、不一致時以條文為準', () => {
    expect(prompt).toContain('（勞動部問答 A）');
    expect(prompt).toContain('不能寫成「法律規定」');
    expect(prompt).toContain('以條文為準');
  });

  it('先前的對話只用來理解問題，不能當作回答依據', () => {
    expect(prompt).toContain('先前的對話只用來理解這一輪的問題');
  });

  it('列出每部法規引用時的簡稱', () => {
    expect(prompt).toContain('勞動基準法：寫成「勞基法」');
    expect(prompt).toContain('勞工請假規則：寫成「勞工請假規則」');
    expect(prompt).toContain('勞工職業災害保險及保護法：寫成「災保法」');
    expect(prompt).toContain('性別平等工作法：寫成「性別平等工作法」');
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

  it('描述情況的長問題後面加上逐一說明的提醒', () => {
    const question = '人資在群組說出缺勤會跟績效、升遷掛鉤，還說病假太多的話以後每次請病假都要附證明，公司可以規定每次請病假都要提供證明嗎？';
    expect(buildUserPrompt(question, [article9_1]).endsWith(`問題：\n${question}\n\n${ANSWER_REMINDER}`)).toBe(true);
    expect(buildUserPrompt('可以拒絕加班嗎', [article9_1])).not.toContain(ANSWER_REMINDER);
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
    for (const law of LAWS) expect(NOT_FOUND_REPLY).toContain(`《${law.name}》`);
  });
});

describe('formatAmbiguousArticleReply', () => {
  it('列出有這一條的法規，並示範怎麼寫法規名稱', () => {
    const reply = formatAmbiguousArticleReply('9', ['勞動基準法', '勞工請假規則'], '勞基法');
    expect(reply).toBe('條號 9 在 2 部法規都有：《勞動基準法》、《勞工請假規則》。請在條號前寫出法規名稱再查一次，例如「勞基法 9」。');
    // 不能被引用檢查當成條號（否則前端會顯示「無法驗證」）
    expect(findCitations(reply, new Set())).toEqual([]);
    // 示範的寫法要能被條號直查解析
    expect(parseArticleOnlyQuery('勞基法 9')?.law?.name).toBe('勞動基準法');
  });
});

describe('buildUserPrompt 勞動部問答', () => {
  const faq = {
    label: 'A',
    id: '7270',
    subcategory: '工資',
    question: '請產假會被扣全勤獎金嗎？',
    answer: '不得扣發。',
    sourceUrl: 'https://www.mol.gov.tw/x/7270/post',
    updated: '2026-04-15',
    similarity: 0.8,
  };

  it('有問答時放在條文與問題之間', () => {
    const prompt = buildUserPrompt('產假扣全勤合法嗎', [article9_1], [faq]);
    expect(prompt).toContain('\n\n勞動部問答：\n[勞動部問答 A]（更新日期 2026-04-15）\n問題：請產假會被扣全勤獎金嗎？\n答案：不得扣發。\n\n問題：\n產假扣全勤合法嗎');
  });

  it('沒有問答時不出現問答區塊', () => {
    expect(buildUserPrompt('產假扣全勤合法嗎', [article9_1])).not.toContain('勞動部問答');
  });
});

describe('buildUserPrompt 勞動部最低工資公告', () => {
  const wage = {
    label: 'A',
    status: 'current' as const,
    name: '最低工資' as const,
    announcedOn: '2025-10-21',
    effectiveOn: '2026-01-01',
    monthly: 29500,
    hourly: 196,
    sourceUrl: 'https://www.mol.gov.tw/1607/28162/28166/28180/99861/28184/29016/',
    checkedAt: '2026-12-08',
  };

  it('有公告時放在問題前面，附上今天的日期', () => {
    const prompt = buildUserPrompt('最低工資多少', [article9_1], [], [], [wage], '2026-12-08');
    expect(prompt).toContain(
      '\n\n勞動部最低工資公告（今天是 2026-12-08）：\n[勞動部公告 A]現在生效：2026-01-01 起，每月最低工資 29,500 元，每小時最低工資 196 元（勞動部 2025-10-21 發布）\n\n問題：\n最低工資多少',
    );
  });

  it('system prompt 要求寫出生效日、分開現在生效與尚未生效的金額', () => {
    const system = buildSystemPrompt();
    expect(system).toContain('（勞動部公告 A）');
    expect(system).toContain('一定要寫出生效日');
  });

  it('沒有公告時不出現公告區塊', () => {
    expect(buildUserPrompt('最低工資多少', [article9_1])).not.toContain('勞動部最低工資公告（');
  });
});

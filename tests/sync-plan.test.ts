import { describe, expect, it } from 'vitest';
import type { ArticleChunk } from '@/lib/chunk';
import { hashSearchText, planSync, splitIntoBatches, withHash, type ExistingArticle, type HashedChunk } from '@/lib/sync-plan';

const MODEL = 'gemini-embedding-2';

function chunk(articleNo: string, overrides: Partial<ArticleChunk> = {}): HashedChunk {
  return withHash({
    lawCode: 'N0030006',
    lawName: '勞工請假規則',
    articleNo,
    partNo: 0,
    articleOrder: Number.parseInt(articleNo, 10),
    chapter: null,
    content: `第 ${articleNo} 條本文`,
    searchText: `勞工請假規則 第 ${articleNo} 條\n第 ${articleNo} 條本文`,
    sourceUrl: `https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0030006&flno=${articleNo}`,
    lawModifiedAt: '2026-09-30',
    ...overrides,
  });
}

function existingFrom(c: HashedChunk, overrides: Partial<ExistingArticle> = {}): ExistingArticle {
  return {
    law_code: c.lawCode,
    article_no: c.articleNo,
    part_no: c.partNo,
    law_name: c.lawName,
    article_order: c.articleOrder,
    chapter: c.chapter,
    content: c.content,
    content_hash: c.contentHash,
    source_url: c.sourceUrl,
    law_modified_at: c.lawModifiedAt,
    embedding_model: MODEL,
    has_embedding: true,
    ...overrides,
  };
}

const articleNos = (chunks: readonly HashedChunk[]) => chunks.map((c) => c.articleNo);

describe('splitIntoBatches', () => {
  it('依大小切批，最後一批可以比較少', () => {
    expect(splitIntoBatches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('空陣列得到空的批次', () => {
    expect(splitIntoBatches([], 80)).toEqual([]);
  });

  it('批次大小不是正整數時丟出錯誤', () => {
    expect(() => splitIntoBatches([1], 0)).toThrow('批次大小必須是正整數');
  });
});

describe('hashSearchText', () => {
  it('相同文字得到相同雜湊，不同文字不同', () => {
    expect(hashSearchText('甲')).toBe(hashSearchText('甲'));
    expect(hashSearchText('甲')).not.toBe(hashSearchText('乙'));
    expect(hashSearchText('甲')).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('planSync', () => {
  it('資料庫是空的：全部要算 embedding', () => {
    const plan = planSync([chunk('1'), chunk('2')], [], MODEL);
    expect(articleNos(plan.toEmbed)).toEqual(['1', '2']);
    expect(plan.toUpdate).toEqual([]);
    expect(plan.toDelete).toEqual([]);
  });

  it('內容沒變：不重算', () => {
    const c = chunk('1');
    const plan = planSync([c], [existingFrom(c)], MODEL);
    expect(articleNos(plan.unchanged)).toEqual(['1']);
    expect(plan.toEmbed).toEqual([]);
  });

  it('search_text 變了（雜湊不同）：重算', () => {
    const old = chunk('1');
    const updated = chunk('1', { content: '修正後本文', searchText: '勞工請假規則 第 1 條\n修正後本文' });
    expect(articleNos(planSync([updated], [existingFrom(old)], MODEL).toEmbed)).toEqual(['1']);
  });

  it('換了 embedding 模型：重算', () => {
    const c = chunk('1');
    const plan = planSync([c], [existingFrom(c, { embedding_model: 'gemini-embedding-001' })], MODEL);
    expect(articleNos(plan.toEmbed)).toEqual(['1']);
  });

  it('還沒有向量：重算', () => {
    const c = chunk('1');
    const plan = planSync([c], [existingFrom(c, { has_embedding: false, embedding_model: null })], MODEL);
    expect(articleNos(plan.toEmbed)).toEqual(['1']);
  });

  it('只有順序、連結或日期變了：只更新欄位，不重算', () => {
    const c = chunk('1');
    const plan = planSync([c], [existingFrom(c, { law_modified_at: '2025-12-09', article_order: 99 })], MODEL);
    expect(articleNos(plan.toUpdate)).toEqual(['1']);
    expect(plan.toEmbed).toEqual([]);
  });

  it('資料裡已經沒有的條文：刪除', () => {
    const kept = chunk('1');
    const removed = chunk('2');
    const plan = planSync([kept], [existingFrom(kept), existingFrom(removed)], MODEL);
    expect(plan.toDelete).toEqual([{ law_code: 'N0030006', article_no: '2', part_no: 0 }]);
  });

  it('改成依款切分：各款要算 embedding，原本整條的那一列刪除', () => {
    const whole = chunk('2');
    const parts = [chunk('2', { partNo: 1, searchText: '勞工請假規則 第 2 條\n一、甲' }), chunk('2', { partNo: 2, searchText: '勞工請假規則 第 2 條\n二、乙' })];
    const plan = planSync(parts, [existingFrom(whole)], MODEL);
    expect(plan.toEmbed.map((c) => c.partNo)).toEqual([1, 2]);
    expect(plan.toDelete).toEqual([{ law_code: 'N0030006', article_no: '2', part_no: 0 }]);
  });

  it('條號重複時丟出錯誤', () => {
    expect(() => planSync([chunk('1'), chunk('1')], [], MODEL)).toThrow('條號重複');
  });
});

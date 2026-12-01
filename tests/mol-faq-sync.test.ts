import { describe, expect, it } from 'vitest';
import { buildFaqRecords, buildFaqSearchText, FAQ_EMBED_ANSWER_CHARS, HELD_OUT_PERCENT, isHeldOut, planFaqSync, type MolFaqEntry } from '@/lib/mol-faq';

const entry = (id: string, answer = '答案內容'): MolFaqEntry => ({
  id,
  subcategoryId: '2292',
  path: `/1607/28690/2282/2284/2292/${id}/post`,
  title: `問題 ${id}`,
  question: `問題 ${id}？`,
  answer,
  updated: '2026-04-15',
  published: null,
});

describe('isHeldOut', () => {
  it('同一個編號結果固定', () => {
    expect(isHeldOut('7270')).toBe(isHeldOut('7270'));
  });

  it('大約 HELD_OUT_PERCENT% 的編號是 held-out', () => {
    const ids = Array.from({ length: 2000 }, (_, index) => String(7000 + index));
    const rate = (ids.filter(isHeldOut).length / ids.length) * 100;
    expect(Math.abs(rate - HELD_OUT_PERCENT)).toBeLessThan(5);
  });
});

describe('buildFaqSearchText', () => {
  it('分類 + 問題 + 截斷的答案', () => {
    const text = buildFaqSearchText('工資', '加班費怎麼算？', '字'.repeat(FAQ_EMBED_ANSWER_CHARS + 100));
    expect(text.startsWith('勞動部常見問答｜工資\n問題：加班費怎麼算？\n答案：')).toBe(true);
    expect(text.length).toBe('勞動部常見問答｜工資\n問題：加班費怎麼算？\n答案：'.length + FAQ_EMBED_ANSWER_CHARS);
  });
});

describe('buildFaqRecords', () => {
  const kept = Array.from({ length: 50 }, (_, index) => String(9000 + index)).find((id) => !isHeldOut(id)) ?? '';
  const held = Array.from({ length: 50 }, (_, index) => String(9000 + index)).find(isHeldOut) ?? '';

  it('排除 held-out、常見問答專區、沒有答案的頁面', () => {
    const { records, excluded } = buildFaqRecords([entry(kept), entry(held), entry('7086'), entry('9999', '  ')]);
    expect(records.map((record) => record.id)).toEqual([kept]);
    expect(excluded).toEqual(
      expect.arrayContaining([
        { id: held, reason: 'held-out' },
        { id: '7086', reason: 'omnibus' },
      ]),
    );
  });

  it('補上分類、次分類與勞動部網址', () => {
    const [record] = buildFaqRecords([entry(kept)]).records;
    expect(record).toMatchObject({
      category: '勞動條件、就業平等',
      subcategory: '工時(休息、休假、請假)',
      sourceUrl: `https://www.mol.gov.tw/1607/28690/2282/2284/2292/${kept}/post`,
      molUpdatedAt: '2026-04-15',
    });
  });
});

describe('planFaqSync', () => {
  const records = [
    { id: 'a', contentHash: 'h1' },
    { id: 'b', contentHash: 'h2' },
    { id: 'c', contentHash: 'h3' },
  ];

  it('新題目、內容變了、模型變了要重算；其餘只更新；多出來的刪除', () => {
    const plan = planFaqSync(
      records,
      [
        { id: 'a', content_hash: 'h1', embedding_model: 'm' },
        { id: 'b', content_hash: 'old', embedding_model: 'm' },
        { id: 'z', content_hash: 'x', embedding_model: 'm' },
      ],
      'm',
    );
    expect(plan.toEmbed.map((record) => record.id)).toEqual(['b', 'c']);
    expect(plan.toUpdate.map((record) => record.id)).toEqual(['a']);
    expect(plan.toDelete).toEqual(['z']);
    expect(planFaqSync(records.slice(0, 1), [{ id: 'a', content_hash: 'h1', embedding_model: 'old-model' }], 'm').toEmbed).toHaveLength(1);
  });
});

import { describe, expect, it } from 'vitest';
import { FAQ_DIRECT_SETTINGS, formatDirectFaqReply, lawsAmendedAfter, pickDirectFaq } from '@/lib/faq-direct';

describe('pickDirectFaq', () => {
  const settings = { minSimilarity: 0.9, minMargin: 0.03 };

  it('第一名過門檻、明顯贏過第二名時選第一名', () => {
    expect(
      pickDirectFaq(
        [
          { id: 'a', similarity: 0.95 },
          { id: 'b', similarity: 0.9 },
        ],
        settings,
      ),
    ).toEqual({ id: 'a', similarity: 0.95 });
  });

  it('第一名不到門檻時不選', () => {
    expect(pickDirectFaq([{ id: 'a', similarity: 0.89 }], settings)).toBeNull();
  });

  it('兩則一樣像時不選', () => {
    expect(
      pickDirectFaq(
        [
          { id: 'a', similarity: 0.95 },
          { id: 'b', similarity: 0.93 },
        ],
        settings,
      ),
    ).toBeNull();
  });

  it('只有一則時只看門檻；沒有結果時不選', () => {
    expect(pickDirectFaq([{ id: 'a', similarity: 0.9 }], settings)?.id).toBe('a');
    expect(pickDirectFaq([], settings)).toBeNull();
  });
});

describe('lawsAmendedAfter', () => {
  const lawModified = new Map<string, string | null>([
    ['勞動基準法', '2024-07-31'],
    ['勞工請假規則', '2019-01-01'],
    ['最低工資法', null],
  ]);

  it('只列出問答更新之後修正過的法規，同一部法規只算一次', () => {
    expect(lawsAmendedAfter(['勞動基準法:38', '勞動基準法:39', '勞工請假規則:7'], '2023-08-31', lawModified)).toEqual(['勞動基準法']);
  });

  it('同一天修正的不算', () => {
    expect(lawsAmendedAfter(['勞動基準法:38'], '2024-07-31', lawModified)).toEqual([]);
  });

  it('問答沒有更新日期時，有修正日期的法規都算；法規沒有修正日期時不算', () => {
    expect(lawsAmendedAfter(['勞動基準法:38', '勞工請假規則:7', '最低工資法:5'], null, lawModified)).toEqual(['勞動基準法', '勞工請假規則']);
  });
});

describe('FAQ_DIRECT_SETTINGS', () => {
  it('是使用者決定的門檻（2026-12-31）：0.80、領先 0.02', () => {
    expect(FAQ_DIRECT_SETTINGS).toEqual({ minSimilarity: 0.8, minMargin: 0.02 });
  });
});

describe('formatDirectFaqReply', () => {
  const faq = { label: 'A', question: '資遣費給付期限為何？', answer: '  應於終止勞動契約30日內發給。\n ', updated: '2023-08-31' };

  it('開頭標明是勞動部說明、帶問答代號與更新日期，接著是原文', () => {
    expect(formatDirectFaqReply(faq, [])).toBe(
      '以下是勞動部常見問答的原文（勞動部問答 A，更新日期 2023-08-31），是勞動部的說明，不是法律條文；條文以下方的現行條文為準。\n\n問：資遣費給付期限為何？\n\n答：應於終止勞動契約30日內發給。',
    );
  });

  it('引用的法規修正過時加一行提醒', () => {
    const reply = formatDirectFaqReply(faq, [{ name: '勞動基準法', modifiedAt: '2024-07-31' }]);
    expect(reply.split('\n')[1]).toBe('提醒：這則問答更新後，勞動基準法曾修正（2024-07-31），內容可能和現行條文不同。');
  });

  it('沒有更新日期時不寫日期', () => {
    expect(formatDirectFaqReply({ ...faq, updated: null }, [])).toMatch(/^以下是勞動部常見問答的原文（勞動部問答 A），/);
  });
});

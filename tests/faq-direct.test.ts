import { describe, expect, it } from 'vitest';
import { lawsAmendedAfter, pickDirectFaq } from '@/lib/faq-direct';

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

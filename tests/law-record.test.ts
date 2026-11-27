import { describe, expect, it } from 'vitest';
import { isLawRecord, normalizeLawName, parseLawRecords } from '@/lib/law-record';

const valid = {
  LawID: 'N0030006',
  LawName: '勞工請假規則',
  LawModifiedDate: '20260930',
  LawAbandonNote: '',
  LawArticles: '第 1 條 內容。',
  LawHistories: '多餘的欄位不影響',
};

describe('isLawRecord', () => {
  it('必要欄位都是字串時為 true', () => {
    expect(isLawRecord(valid)).toBe(true);
  });

  it('缺欄位或型別不符時為 false', () => {
    expect(isLawRecord(null)).toBe(false);
    expect(isLawRecord({ ...valid, LawArticles: undefined })).toBe(false);
    expect(isLawRecord({ ...valid, LawID: 30006 })).toBe(false);
  });
});

describe('parseLawRecords', () => {
  it('取出 records 陣列裡的法規', () => {
    expect(parseLawRecords({ total: 1, records: [valid] })).toEqual([valid]);
  });

  it('沒有 records 陣列時丟出錯誤', () => {
    expect(() => parseLawRecords({ error: 'Access denied' })).toThrow('缺少 records 陣列');
  });

  it('有一筆格式不符時丟出錯誤', () => {
    expect(() => parseLawRecords({ records: [valid, { LawID: 'X' }] })).toThrow('第 1 筆缺少必要欄位');
  });
});

describe('normalizeLawName', () => {
  it('去掉名稱後面的制定或修正日期註記', () => {
    expect(normalizeLawName('最低工資法（112.12.27制定）')).toBe('最低工資法');
    expect(normalizeLawName('某某法（113.01.01修正） ')).toBe('某某法');
  });

  it('沒有日期註記時原樣回傳，名稱中間的括號不受影響', () => {
    expect(normalizeLawName('勞動基準法')).toBe('勞動基準法');
    expect(normalizeLawName('勞工職業災害保險及保護法（災保法）')).toBe('勞工職業災害保險及保護法（災保法）');
  });
});

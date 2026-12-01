import { describe, expect, it } from 'vitest';
import { buildLawVersions, toTaipeiDate } from '@/lib/data-version';
import type { LawSource } from '@/lib/laws';

const laws: LawSource[] = [
  { code: 'A', name: '甲法', aliases: [] },
  { code: 'B', name: '乙法', aliases: [] },
];

describe('buildLawVersions', () => {
  it('依 LAWS 的順序排列，並帶入日期與條數', () => {
    const rows = [
      { law_code: 'B', law_name: '乙法', law_modified_at: '2026-01-21', article_count: 97 },
      { law_code: 'A', law_name: '甲法', law_modified_at: '2024-07-31', article_count: 98 },
    ];
    expect(buildLawVersions(rows, laws)).toEqual([
      { code: 'A', name: '甲法', modifiedAt: '2024-07-31', articleCount: 98 },
      { code: 'B', name: '乙法', modifiedAt: '2026-01-21', articleCount: 97 },
    ]);
  });

  it('資料庫沒有的法規日期為 null、條數為 0；不在 LAWS 裡的忽略', () => {
    const rows = [{ law_code: 'X', law_name: '其他法', law_modified_at: '2020-01-01', article_count: 3 }];
    expect(buildLawVersions(rows, laws)).toEqual([
      { code: 'A', name: '甲法', modifiedAt: null, articleCount: 0 },
      { code: 'B', name: '乙法', modifiedAt: null, articleCount: 0 },
    ]);
  });
});

describe('toTaipeiDate', () => {
  it('轉成台灣時間的日期（UTC 16:00 以後是台灣隔天）', () => {
    expect(toTaipeiDate('2026-12-01T15:59:00Z')).toBe('2026-12-01');
    expect(toTaipeiDate('2026-12-01T16:00:00Z')).toBe('2026-12-02');
  });

  it('空值或無法解析時回傳 null', () => {
    expect(toTaipeiDate(null)).toBeNull();
    expect(toTaipeiDate(undefined)).toBeNull();
    expect(toTaipeiDate('不是日期')).toBeNull();
  });
});

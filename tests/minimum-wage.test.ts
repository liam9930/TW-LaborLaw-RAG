import { describe, expect, it } from 'vitest';
import table from '@/data/minimum-wage.json';
import { segmentAnswer } from '@/lib/citations';
import {
  describeWageNotice,
  findWageCitations,
  formatAmount,
  formatWageBlock,
  missingNextYearReminder,
  parseMinimumWageData,
  selectWageNotices,
  wantsMinimumWage,
  type MinimumWageEntry,
} from '@/lib/minimum-wage';

const MOL_URL = 'https://www.mol.gov.tw/1607/28162/28166/28180/99861/28184/29016/';

const entry = (effectiveOn: string, announcedOn: string, monthly: number, hourly: number): MinimumWageEntry => ({
  name: '最低工資',
  announcedOn,
  effectiveOn,
  monthly,
  hourly,
  sourceUrl: MOL_URL,
  checkedAt: '2026-12-08',
});

const ENTRIES = [entry('2025-01-01', '2024-09-19', 28590, 190), entry('2026-01-01', '2025-10-21', 29500, 196), entry('2027-01-01', '2026-10-16', 30900, 205)];

describe('parseMinimumWageData', () => {
  it('data/minimum-wage.json 格式正確，依生效日排序', () => {
    const entries = parseMinimumWageData(table);
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.map((item) => item.effectiveOn)).toEqual([...entries.map((item) => item.effectiveOn)].sort());
  });

  it('依生效日排序', () => {
    expect(parseMinimumWageData([ENTRIES[2], ENTRIES[0], ENTRIES[1]]).map((item) => item.effectiveOn)).toEqual(['2025-01-01', '2026-01-01', '2027-01-01']);
  });

  it('格式不符時丟出錯誤', () => {
    expect(() => parseMinimumWageData({})).toThrow('必須是陣列');
    expect(() => parseMinimumWageData([{ ...ENTRIES[0], name: '基本薪資' }])).toThrow('name');
    expect(() => parseMinimumWageData([{ ...ENTRIES[0], effectiveOn: '2025/01/01' }])).toThrow('日期格式');
    expect(() => parseMinimumWageData([{ ...ENTRIES[0], monthly: 28590.5 }])).toThrow('正整數');
    expect(() => parseMinimumWageData([{ ...ENTRIES[0], hourly: '190' }])).toThrow('正整數');
    expect(() => parseMinimumWageData([{ ...ENTRIES[0], sourceUrl: 'https://example.com/' }])).toThrow('勞動部網址');
    expect(() => parseMinimumWageData([{ ...ENTRIES[0], announcedOn: '2025-02-01' }])).toThrow('早於發布日期');
    expect(() => parseMinimumWageData([ENTRIES[0], { ...ENTRIES[0], monthly: 1 }])).toThrow('兩筆生效日');
  });
});

describe('selectWageNotices', () => {
  it('現在生效的是 A，已公告還沒生效的是 B', () => {
    const notices = selectWageNotices(ENTRIES, '2026-12-08');
    expect(notices.map((notice) => [notice.label, notice.status, notice.monthly])).toEqual([
      ['A', 'current', 29500],
      ['B', 'upcoming', 30900],
    ]);
  });

  it('生效日當天就算現在生效；沒有下一筆就只送一筆', () => {
    expect(selectWageNotices(ENTRIES, '2027-01-01').map((notice) => [notice.label, notice.status, notice.monthly])).toEqual([['A', 'current', 30900]]);
  });

  it('還沒發布的不送', () => {
    expect(selectWageNotices(ENTRIES, '2026-03-01').map((notice) => notice.monthly)).toEqual([29500]);
  });
});

describe('wantsMinimumWage', () => {
  it('問題提到最低工資、基本工資、最低薪資就帶出', () => {
    expect(wantsMinimumWage('現在的基本工資是多少', [])).toBe(true);
    expect(wantsMinimumWage('最低工資多少', [])).toBe(true);
    expect(wantsMinimumWage('最低薪資有調漲嗎', [])).toBe(true);
  });

  it('檢索到最低工資法或勞基法第 21 條也帶出', () => {
    expect(wantsMinimumWage('薪水最低不能低於多少', ['最低工資法:5'])).toBe(true);
    expect(wantsMinimumWage('工資怎麼議定', ['勞動基準法:21'])).toBe(true);
  });

  it('只提到時薪、月薪不帶出（2026-12-08 使用者決定）', () => {
    expect(wantsMinimumWage('加班費的時薪怎麼算', ['勞動基準法:24'])).toBe(false);
    expect(wantsMinimumWage('月薪怎麼算平均工資', ['勞動基準法:2'])).toBe(false);
  });
});

describe('格式', () => {
  it('金額加千分位', () => {
    expect(formatAmount(29500)).toBe('29,500');
    expect(formatAmount(196)).toBe('196');
  });

  it('白話內容寫出生效日與月薪、時薪', () => {
    expect(describeWageNotice(ENTRIES[1])).toBe('2026-01-01 起，每月最低工資 29,500 元，每小時最低工資 196 元');
  });

  it('prompt 區塊附上今天的日期，分開標示現在生效與尚未生效', () => {
    const block = formatWageBlock(selectWageNotices(ENTRIES, '2026-12-08'), '2026-12-08');
    expect(block).toBe(
      [
        '勞動部最低工資公告（今天是 2026-12-08）：',
        '[勞動部公告 A]現在生效：2026-01-01 起，每月最低工資 29,500 元，每小時最低工資 196 元（勞動部 2025-10-21 發布）',
        '[勞動部公告 B]已公告、尚未生效：2027-01-01 起，每月最低工資 30,900 元，每小時最低工資 205 元（勞動部 2026-10-16 發布）',
      ].join('\n'),
    );
    expect(formatWageBlock([], '2026-12-08')).toBe('');
  });
});

describe('findWageCitations', () => {
  it('代號是這一輪送進去的才通過檢查', () => {
    const answer = '目前每月 29,500 元（勞動部公告 A）；明年起 30,900 元（勞動部公告 C）。';
    expect(findWageCitations(answer, new Set(['A', 'B'])).map((citation) => [citation.text, citation.verified])).toEqual([
      ['勞動部公告 A', true],
      ['勞動部公告 C', false],
    ]);
  });

  it('segmentAnswer 把公告標註切成 wage 片段', () => {
    const answer = '每月 29,500 元（勞動部公告 A）。';
    const segments = segmentAnswer(answer, [], [], [], findWageCitations(answer, new Set(['A'])));
    expect(segments.map((segment) => segment.type)).toEqual(['text', 'wage', 'text']);
  });
});

describe('missingNextYearReminder', () => {
  it('11 月起還沒有下一年 1 月 1 日的資料才提醒', () => {
    expect(missingNextYearReminder(ENTRIES, '2027-11-02')).toContain('2028-01-01');
    expect(missingNextYearReminder(ENTRIES, '2027-10-31')).toBeNull();
    expect(missingNextYearReminder(ENTRIES, '2026-12-08')).toBeNull();
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildSearchText, buildSourceUrl, chunkLaw, formatLawDate, parseArticles } from '@/lib/chunk';
import { parseLawRecords, type LawRecord } from '@/lib/law-record';

function loadFixture(lawCode: string): LawRecord {
  const raw: unknown = JSON.parse(readFileSync(`fixtures/openfun-moj-law-${lawCode}.json`, 'utf8'));
  const [record] = parseLawRecords(raw);
  return record;
}

describe('parseArticles（合成資料）', () => {
  it('條與條用 \\n 分隔、項與項用 \\r\\n 分隔', () => {
    const text = '   第 一 章 總則\n第 1 條 第一項。\r\n第二項。\n第 2 條 只有一項。\n';
    expect(parseArticles(text)).toEqual([
      { articleNo: '1', articleOrder: 1, chapter: '第 一 章 總則', content: '第一項。\n第二項。', deleted: false },
      { articleNo: '2', articleOrder: 2, chapter: '第 一 章 總則', content: '只有一項。', deleted: false },
    ]);
  });

  it('項的內容以「第 X 條」開頭時不會被誤切成新的一條', () => {
    const text = '第 1 條 第一項。\r\n第 3 條規定之情形，不在此限。\n第 2 條 下一條。';
    const articles = parseArticles(text);
    expect(articles.map((a) => a.articleNo)).toEqual(['1', '2']);
    expect(articles[0].content).toBe('第一項。\n第 3 條規定之情形，不在此限。');
  });

  it('沒有章的法規，chapter 為 null', () => {
    expect(parseArticles('第 1 條 內容。')[0].chapter).toBeNull();
  });

  it('有節時，chapter 合併章與節；換章時清除節', () => {
    const text = '   第 一 章 總則\n   第 一 節 通則\n第 1 條 甲。\n   第 二 章 附則\n第 2 條 乙。';
    const [first, second] = parseArticles(text);
    expect(first.chapter).toBe('第 一 章 總則 第 一 節 通則');
    expect(second.chapter).toBe('第 二 章 附則');
  });

  it('標記「（刪除）」的條文，刪除的條文仍佔一個順序', () => {
    const articles = parseArticles('第 1 條 甲。\n第 2 條 （刪除）\n第 3 條 丙。');
    expect(articles.map((a) => [a.articleNo, a.articleOrder, a.deleted])).toEqual([
      ['1', 1, false],
      ['2', 2, true],
      ['3', 3, false],
    ]);
  });

  it('遇到無法辨識的區塊時丟出錯誤', () => {
    expect(() => parseArticles('第 1 條 甲。\n這不是條文')).toThrow('無法辨識的條文區塊');
  });
});

describe('formatLawDate', () => {
  it('YYYYMMDD 轉成 YYYY-MM-DD', () => {
    expect(formatLawDate('20240731')).toBe('2024-07-31');
  });

  it('格式不符時回傳 null', () => {
    expect(formatLawDate('')).toBeNull();
    expect(formatLawDate('2024-07-31')).toBeNull();
  });
});

describe('buildSourceUrl', () => {
  it('產生法務部單條原文連結，-1 條號直接放進 flno', () => {
    expect(buildSourceUrl('N0030001', '32-1')).toBe('https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0030001&flno=32-1');
  });
});

describe('buildSearchText', () => {
  it('前面加上法規名稱、條號、章節', () => {
    expect(buildSearchText('勞動基準法', '32', '第 四 章 工作時間、休息、休假', '本文')).toBe('勞動基準法 第 32 條 第 四 章 工作時間、休息、休假\n本文');
  });

  it('沒有章節時省略', () => {
    expect(buildSearchText('勞工請假規則', '9-1', null, '本文')).toBe('勞工請假規則 第 9-1 條\n本文');
  });
});

describe('chunkLaw（fixtures 真實資料）', () => {
  it('勞動基準法：98 條、12 章，含 -1／-2 條號', () => {
    const chunks = chunkLaw(loadFixture('N0030001'));
    expect(chunks).toHaveLength(98);
    expect(new Set(chunks.map((c) => c.chapter)).size).toBe(12);
    expect(chunks.filter((c) => c.articleNo.includes('-')).map((c) => c.articleNo)).toEqual(['9-1', '10-1', '15-1', '17-1', '22-1', '30-1', '32-1', '63-1', '79-1', '80-1', '84-1', '84-2']);
  });

  it('勞動基準法：條號唯一，順序遞增，10-1 排在 10 和 11 之間', () => {
    const chunks = chunkLaw(loadFixture('N0030001'));
    const numbers = chunks.map((c) => c.articleNo);
    expect(new Set(numbers).size).toBe(numbers.length);
    const orders = chunks.map((c) => c.articleOrder);
    expect([...orders].sort((a, b) => a - b)).toEqual(orders);
    expect(numbers.slice(numbers.indexOf('10'), numbers.indexOf('10') + 3)).toEqual(['10', '10-1', '11']);
  });

  it('勞動基準法第 32 條：章節、本文分項、連結與日期', () => {
    const article = chunkLaw(loadFixture('N0030001')).find((c) => c.articleNo === '32');
    expect(article).toMatchObject({
      lawCode: 'N0030001',
      lawName: '勞動基準法',
      chapter: '第 四 章 工作時間、休息、休假',
      sourceUrl: 'https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0030001&flno=32',
      lawModifiedAt: '2024-07-31',
    });
    expect(article?.content.startsWith('雇主有使勞工在正常工作時間以外工作之必要者')).toBe(true);
    expect(article?.content.split('\n').length).toBeGreaterThan(1);
    expect(article?.content).not.toContain('\r');
    expect(article?.searchText.startsWith('勞動基準法 第 32 條 第 四 章 工作時間、休息、休假\n')).toBe(true);
  });

  it('勞動基準法施行細則：排除 7 條「（刪除）」的條文', () => {
    const record = loadFixture('N0030002');
    const parsed = parseArticles(record.LawArticles);
    const chunks = chunkLaw(record);
    expect(parsed.filter((a) => a.deleted).map((a) => a.articleNo)).toEqual(['4-1', '8', '14', '23', '28', '48', '49']);
    expect(chunks).toHaveLength(parsed.length - 7);
    expect(chunks.some((c) => c.content === '（刪除）')).toBe(false);
  });

  it('勞工請假規則：沒有章，第 9-1 條內容正確', () => {
    const chunks = chunkLaw(loadFixture('N0030006'));
    expect(chunks).toHaveLength(13);
    expect(chunks.every((c) => c.chapter === null)).toBe(true);
    const article = chunks.find((c) => c.articleNo === '9-1');
    expect(article?.content).toContain('雇主不得因勞工請普通傷病假而為不利之處分');
    expect(article?.content.split('\n')).toHaveLength(3);
  });
});

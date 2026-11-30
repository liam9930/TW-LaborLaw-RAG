import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildSearchText, buildSourceUrl, chunkLaw, formatLawDate, parseArticles, splitClauses } from '@/lib/chunk';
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

describe('parseArticles：款層級標題（合成資料）', () => {
  it('章 → 節 → 款依序組成章節；新的章清掉節與款', () => {
    const text = ['第 一 章 總則', '第 1 條 甲', '   第 二 章 給付', '      第 一 節 保險給付', '         第 一 款 總則', '第 2 條 乙', '   第 三 章 附則', '第 3 條 丙']
      .join('\n')
      .replace('第 一 章', '   第 一 章');
    expect(parseArticles(text).map((a) => a.chapter)).toEqual(['第 一 章 總則', '第 二 章 給付 第 一 節 保險給付 第 一 款 總則', '第 三 章 附則']);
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
  it('勞動基準法：98 條（第 2 條依款切成 10 個 chunk，共 107 個）、12 章，含 -1／-2 條號', () => {
    const chunks = chunkLaw(loadFixture('N0030001'));
    expect(chunks).toHaveLength(107);
    expect(new Set(chunks.map((c) => c.articleNo)).size).toBe(98);
    expect(new Set(chunks.map((c) => c.chapter)).size).toBe(12);
    expect(chunks.filter((c) => c.articleNo.includes('-')).map((c) => c.articleNo)).toEqual(['9-1', '10-1', '15-1', '17-1', '22-1', '30-1', '32-1', '63-1', '79-1', '80-1', '84-1', '84-2']);
  });

  it('勞動基準法：條號 + 款次唯一，順序遞增，10-1 排在 10 和 11 之間', () => {
    const chunks = chunkLaw(loadFixture('N0030001'));
    const keys = chunks.map((c) => `${c.articleNo}:${c.partNo}`);
    expect(new Set(keys).size).toBe(keys.length);
    const numbers = [...new Set(chunks.map((c) => c.articleNo))];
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

  it('最低工資法：歐噴名稱帶日期註記，chunk 的法規名稱去掉註記；19 條、沒有章', () => {
    const record = loadFixture('N0030028');
    expect(record.LawName).toBe('最低工資法（112.12.27制定）');
    const chunks = chunkLaw(record);
    expect(chunks).toHaveLength(19);
    expect(chunks.every((c) => c.lawName === '最低工資法' && c.chapter === null && c.partNo === 0)).toBe(true);
    const article = chunks.find((c) => c.articleNo === '18');
    expect(article?.searchText).toBe('最低工資法 第 18 條\n本法施行後，其他法規關於基本工資之規定，適用本法最低工資之規定。');
    expect(article?.sourceUrl).toBe('https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0030028&flno=18');
  });

  it('勞動基準法第 2 條依款切分：10 款各一個 chunk，本文仍是整條', () => {
    const parts = chunkLaw(loadFixture('N0030001')).filter((c) => c.articleNo === '2');
    expect(parts.map((c) => c.partNo)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(new Set(parts.map((c) => c.content)).size).toBe(1);
    expect(parts[0].content).toContain('十、要派契約');
    expect(parts[2].searchText).toBe(`勞動基準法 第 2 條 第 一 章 總則\n本法用詞，定義如下：\n${parts[0].content.split('\n')[3]}`);
    expect(parts[2].searchText).toContain('三、工資：');
    expect(parts[2].searchText).not.toContain('四、平均工資');
  });

  it('其他條文不切分，款次為 0', () => {
    const chunks = chunkLaw(loadFixture('N0030001')).filter((c) => c.articleNo !== '2');
    expect(chunks.every((c) => c.partNo === 0)).toBe(true);
  });

  // 第 6 步加入的法規（2026-11-27 抓取的歐噴資料）
  it.each([
    ['N0030002', '勞動基準法施行細則', 63, ['4-1', '8', '14', '23', '28', '48', '49']],
    ['N0030014', '性別平等工作法', 49, ['22']],
    ['N0050031', '勞工職業災害保險及保護法', 109, []],
    ['N0050001', '勞工保險條例', 97, ['21', '21-1', '38', '47', '60', '61', '75']],
    ['N0050021', '就業保險法', 47, []],
    ['N0030020', '勞工退休金條例', 67, ['22', '47']],
  ])('%s %s：%i 條，排除刪除的條文 %j', (code, lawName, count, deleted) => {
    const record = loadFixture(code);
    const chunks = chunkLaw(record);
    expect(chunks).toHaveLength(count);
    expect(chunks.every((c) => c.lawName === lawName && c.lawCode === code && c.partNo === 0)).toBe(true);
    expect(
      parseArticles(record.LawArticles)
        .filter((a) => a.deleted)
        .map((a) => a.articleNo),
    ).toEqual(deleted);
    const keys = chunks.map((c) => c.articleNo);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('勞工職業災害保險及保護法：章 → 節 → 款三層標題，換節時清掉款', () => {
    const chunks = chunkLaw(loadFixture('N0050031'));
    const chapterOf = (no: string) => chunks.find((c) => c.articleNo === no)?.chapter;
    expect(chapterOf('26')).toBe('第 二 章 職業災害保險 第 四 節 保險給付 第 一 款 總則');
    expect(chapterOf('42')).toBe('第 二 章 職業災害保險 第 四 節 保險給付 第 三 款 傷病給付');
    expect(chunks.find((c) => c.articleNo === '42')?.searchText.startsWith('勞工職業災害保險及保護法 第 42 條 第 二 章 職業災害保險 第 四 節 保險給付 第 三 款 傷病給付\n')).toBe(true);
    const afterBenefits = chunks.filter((c) => c.chapter?.startsWith('第 二 章 職業災害保險 第 五 節'));
    expect(afterBenefits.length).toBeGreaterThan(0);
    expect(afterBenefits.every((c) => !c.chapter?.includes('款'))).toBe(true);
  });
});

describe('splitClauses', () => {
  it('前言與各款分開，沒有款號的行併入前一款', () => {
    expect(splitClauses('定義如下：\n一、甲：說明\n補充說明\n二、乙：說明')).toEqual({ preamble: '定義如下：', clauses: ['一、甲：說明\n補充說明', '二、乙：說明'] });
  });

  it('十以上的款號也能辨識', () => {
    expect(splitClauses('一、甲\n十、乙\n十一、丙').clauses).toHaveLength(3);
  });

  it('沒有款號時丟出錯誤', () => {
    expect(() => splitClauses('勞工結婚者給予婚假十四日。')).toThrow('無法依款切分');
  });
});

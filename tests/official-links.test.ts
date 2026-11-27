import { describe, expect, it } from 'vitest';
import table from '@/data/official-links.json';
import { linksForKeys, parseOfficialLinks } from '@/lib/official-links';

const link = { title: '歷年最低工資/基本工資調整', url: 'https://www.mol.gov.tw/1607/28162/28166/28180/99861/28184/29016/', checkedAt: '2026-11-27' };

describe('parseOfficialLinks', () => {
  it('接受每一部收錄法規的條號鍵，略過 $ 開頭的說明欄位', () => {
    const table = parseOfficialLinks({ $comment: '說明', '勞動基準法:21': [link], '勞工請假規則:9-1': [link], '最低工資法:13': [link] });
    expect(Object.keys(table)).toEqual(['勞動基準法:21', '勞工請假規則:9-1', '最低工資法:13']);
  });

  it('data/official-links.json 格式正確', () => {
    expect(parseOfficialLinks(table)['最低工資法:13']).toEqual([link]);
  });

  it('沒收錄的法規、非勞動部網址、日期格式不符時丟出錯誤', () => {
    expect(() => parseOfficialLinks({ '民法:1': [link] })).toThrow('條號格式不符');
    expect(() => parseOfficialLinks({ '最低工資法:13': [{ ...link, url: 'https://example.com/' }] })).toThrow('不是勞動部網址');
    expect(() => parseOfficialLinks({ '最低工資法:13': [{ ...link, checkedAt: '2026/11/27' }] })).toThrow('checkedAt 格式不符');
  });
});

describe('linksForKeys', () => {
  it('只列出有連結的條文', () => {
    const table = parseOfficialLinks({ '最低工資法:13': [link] });
    expect(linksForKeys(table, ['最低工資法:13', '勞動基準法:24'])).toEqual({ '最低工資法:13': [link] });
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildInterpRecords, decodeHtml, designationOf, joinWrappedText, isEmptyDetail, isErrorPage, parseInterpDetail, parseInterpList, relatedArticleKeys, rocDateToIso } from '@/lib/mol-interp';

const fixture = (name: string) => readFileSync(`fixtures/mol-interp/${name}`, 'utf8');

describe('decodeHtml / rocDateToIso', () => {
  it('解碼數字實體', () => {
    expect(decodeHtml('&#21214;&#21205;&#37096; &amp; x')).toBe('勞動部 & x');
  });

  it('民國日期轉西元', () => {
    expect(rocDateToIso('民國 115 年 01 月 09 日')).toBe('2026-01-09');
    expect(rocDateToIso('沒有日期')).toBeNull();
  });
});

describe('joinWrappedText', () => {
  it('同一段的換行接起來，段落開頭另起一行，標籤與連續空白縮短', () => {
    const text = '\n主    旨：有關病假疑義，請查\n          照。\n說    明：一、依第 9  條規定：\n              「全勤獎金」。\n          二、次查。\n';
    expect(joinWrappedText(text)).toBe('主旨：有關病假疑義，請查照。\n說明：一、依第 9 條規定：「全勤獎金」。\n二、次查。');
  });
});

describe('isEmptyDetail / isErrorPage', () => {
  it('用錯類別查文號時 FDLink 沒有值；錯誤頁有固定訊息', () => {
    expect(isEmptyDetail('<input type="hidden" name="ctl00$cph_content$FDLink" id="cph_content_FDLink" />')).toBe(true);
    expect(isEmptyDetail(fixture('detail-1140149454.html'))).toBe(false);
    expect(isErrorPage('<p>系統發生非預期錯誤，請稍後再試</p>')).toBe(true);
    expect(isErrorPage(fixture('detail-1140149454.html'))).toBe(false);
  });
});

describe('parseInterpList（用真實頁面）', () => {
  it('勞基法第 24 條第 1 頁：65 筆、4 頁、每頁 20 筆', () => {
    const page = parseInterpList(fixture('list-lsa-24-p1.html'));
    expect(page).toMatchObject({ total: 65, pageCount: 4 });
    expect(page.items).toHaveLength(20);
    expect(page.items[0]).toEqual({
      docNo: '勞動條 2字第 1140149454 號函',
      number: '1140149454',
      designation: '勞動條 2',
      issuedOn: '2026-01-09',
      abolished: false,
      subject: '勞動部就勞工請假規則第 4 條第 3 項普通傷病假工資，涉及病假以日或以小時計算全勤獎金扣發比例，及勞工工資如按月計酬，其「1 日工資」等相關之計算規定說明',
    });
  });

  it('最後一頁：5 筆都標「廢」', () => {
    const page = parseInterpList(fixture('list-lsa-24-p4.html'));
    expect(page.items).toHaveLength(5);
    expect(page.items.every((item) => item.abolished)).toBe(true);
    expect(page.items[0]).toMatchObject({ docNo: '台（90）勞動 2字第 0063316 號書函', number: '0063316', issuedOn: '2001-12-31' });
  });
});

describe('parseInterpDetail（用真實頁面）', () => {
  it('相關法條對到多部法規、多個條號；說明不含正本、副本', () => {
    const detail = parseInterpDetail(fixture('detail-1140149454.html'));
    expect(detail).toMatchObject({
      id: '2026-01-09:1140149454',
      number: '1140149454',
      issuer: '勞動部',
      docNo: '勞動條 2字第 1140149454 號函',
      issuedOn: '2026-01-09',
      abolished: false,
      recordCount: 1,
    });
    expect(detail.related).toEqual([
      { molLawId: 'FL014935', lawName: '勞工請假規則', articleNos: ['4', '9'] },
      { molLawId: 'FL014930', lawName: '勞動基準法', articleNos: ['2', '24', '32-1'] },
      { molLawId: 'FL014931', lawName: '勞動基準法施行細則', articleNos: ['7'] },
    ]);
    expect(detail.body).toMatch(/^主旨：有關勞工請假規則第 4 條第 3 項普通傷病假工資計算規定疑義，請查照並轉知所屬。\n說明：一、/);
    expect(detail.body).toContain('勞動條 2 字第 1140149242 號函釋');
    expect(detail.body).not.toMatch(/正本|副本/);
  });

  it('廢止的函釋', () => {
    expect(parseInterpDetail(fixture('detail-0063316.html'))).toMatchObject({ docNo: '台（90）勞動 2字第 0063316 號書函', abolished: true, issuedOn: '2001-12-31' });
  });

  it('舊函釋只有「全文內容」', () => {
    const detail = parseInterpDetail(fixture('detail-022170.html'));
    expect(detail).toMatchObject({ issuer: '行政院勞工委員會', issuedOn: '1997-06-12', related: [{ molLawId: 'FL014930', lawName: '勞動基準法', articleNos: ['30-1'] }] });
    expect(detail.body).toBe('全文內容：指定加油站業為勞動基準法第三十條之一之行業。');
  });
});

describe('designationOf', () => {
  it('取出字別（去掉「廢」）', () => {
    expect(designationOf('（89）台勞動二字第 0021799 號')).toBe('（89）台勞動二');
    expect(designationOf('廢 台（90）勞動 2字第 0063316 號書函')).toBe('台（90）勞動 2');
    expect(designationOf('勞動條 2字第 1140149454 號函')).toBe('勞動條 2');
  });
});

describe('relatedArticleKeys / buildInterpRecords', () => {
  it('只留收錄法規的條號', () => {
    expect(
      relatedArticleKeys([
        { molLawId: 'FL014930', lawName: '勞動基準法', articleNos: ['24', '32-1'] },
        { molLawId: 'FL099999', lawName: '就業服務法', articleNos: ['5'] },
      ]),
    ).toEqual(['勞動基準法:24', '勞動基準法:32-1']);
  });

  it('排除廢止的函釋；固定連結用文號、類別與序號', () => {
    const { records, excluded } = buildInterpRecords([
      { detail: parseInterpDetail(fixture('detail-1140149454.html')), recordNo: 1, mode: null },
      { detail: parseInterpDetail(fixture('detail-0063316.html')), recordNo: 1, mode: '007' },
    ]);
    expect(excluded).toEqual([{ id: '2001-12-31:0063316', reason: 'abolished' }]);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      id: '2026-01-09:1140149454',
      relatedKeys: ['勞工請假規則:4', '勞工請假規則:9', '勞動基準法:2', '勞動基準法:24', '勞動基準法:32-1', '勞動基準法施行細則:7'],
      sourceUrl: 'https://laws.mol.gov.tw/FLAW/FLAWDOC03.aspx?datatype=etype&N1=%E5%8B%9E%E5%8B%95%E6%A2%9D%202&N2=1140149454&cnt=1&now=1&lnabndn=1&recordno=1',
    });
    expect(records[0].searchText).toMatch(/^勞動部函釋｜勞工請假規則第4條、/);
    const [order] = buildInterpRecords([{ detail: parseInterpDetail(fixture('detail-1140149454.html')), recordNo: 2, mode: '007' }]).records;
    expect(order.sourceUrl).toBe('https://laws.mol.gov.tw/FLAW/FLAWDOC03.aspx?datatype=etype&N1=%E5%8B%9E%E5%8B%95%E6%A2%9D%202&N2=1140149454&cnt=1&mode=007&now=1&lnabndn=1&recordno=2');
  });
});

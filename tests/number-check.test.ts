import { describe, expect, it } from 'vitest';
import { findCitations } from '@/lib/citations';
import { checkNumbers, extractNumbers, parseChineseAmount } from '@/lib/number-check';

describe('parseChineseAmount', () => {
  it('解析到萬位', () => {
    expect(parseChineseAmount('十四')).toBe(14);
    expect(parseChineseAmount('一百零五')).toBe(105);
    expect(parseChineseAmount('二萬八千五百九十')).toBe(28590);
    expect(parseChineseAmount('萬')).toBe(10000);
  });

  it('無法解析時回傳 null', () => {
    expect(parseChineseAmount('')).toBeNull();
    expect(parseChineseAmount('四二')).toBeNull();
    expect(parseChineseAmount('十a')).toBeNull();
  });
});

describe('extractNumbers', () => {
  it('國字與阿拉伯數字正規化成同一個值，同義單位統一', () => {
    expect(extractNumbers('婚假十四日、事假 14 天、每日 8 小時、三個月、每二週').map((mention) => mention.canonical)).toEqual(['14日', '14日', '8小時', '3月', '2週']);
  });

  it('千分位、小數、分數與百分比', () => {
    expect(extractNumbers('月薪 28,590 元，加給 1.34 倍，加給三分之一，百分之六，6%').map((mention) => mention.canonical)).toEqual(['28590元', '1.34倍', '1/3', '6%', '6%']);
  });

  it('不算「第 X」的序數，也不算沒有單位的數字', () => {
    expect(extractNumbers('第 2 項、第一年、共 3 人、一般情形')).toEqual([]);
  });

  it('記錄位置', () => {
    expect(extractNumbers('給予十四日')).toEqual([{ start: 2, end: 5, text: '十四日', canonical: '14日' }]);
  });
});

describe('checkNumbers', () => {
  const contents = new Map([
    ['勞工請假規則:2', '勞工結婚者給予婚假十四日，工資照給。'],
    ['勞工請假規則:7', '勞工因有事故必須親自處理者，得請事假，一年內合計不得超過十四日。'],
  ]);
  const check = (answer: string, retrieved: string[] = ['勞工請假規則:2', '勞工請假規則:7']) => checkNumbers(answer, findCitations(answer, new Set(retrieved)), contents);

  it('引用條文裡找得到的數字不標', () => {
    expect(check('結婚可以請婚假 14 天（勞工請假規則第 2 條）。')).toEqual({ checked: 1, issues: [] });
  });

  it('引用條文裡找不到的數字標出來', () => {
    const answer = '結婚可以請婚假八日（勞工請假規則第 2 條）。';
    expect(check(answer)).toEqual({ checked: 1, issues: [{ start: 7, end: 9, text: '八日', canonical: '8日', articleKeys: ['勞工請假規則:2'] }] });
  });

  it('同一句引用多條時，任一條找得到就算通過', () => {
    expect(check('事假一年十四日（勞工請假規則第 2 條、第 7 條）。').issues).toEqual([]);
  });

  it('只看同一句的引用', () => {
    expect(check('事假一年十四日（勞工請假規則第 7 條）。婚假八日（勞工請假規則第 2 條）。').issues.map((issue) => issue.text)).toEqual(['八日']);
  });

  it('沒有通過檢查的引用、或引用了問答、函釋、或有計算的句子不檢查', () => {
    expect(check('婚假八日（勞工請假規則第 2 條）。', [])).toEqual({ checked: 0, issues: [] });
    expect(check('婚假八日。')).toEqual({ checked: 0, issues: [] });
    expect(check('婚假八日（勞工請假規則第 2 條、勞動部問答 A）。')).toEqual({ checked: 0, issues: [] });
    expect(check('8 小時 × 3 日共 24 小時（勞工請假規則第 2 條）。')).toEqual({ checked: 0, issues: [] });
  });

  it('條號標註本身的數字不檢查', () => {
    expect(check('依勞工請假規則第 2 條給予婚假十四日（勞工請假規則第 2 條）。')).toEqual({ checked: 1, issues: [] });
  });
});

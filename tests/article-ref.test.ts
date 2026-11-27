import { describe, expect, it } from 'vitest';
import { articleKey, buildArticleNo, parseArticleOnlyQuery, parseChineseNumber, parseNumber } from '@/lib/article-ref';

describe('parseChineseNumber', () => {
  it.each([
    ['一', 1],
    ['十', 10],
    ['十二', 12],
    ['四十二', 42],
    ['一百', 100],
    ['一百零五', 105],
    ['兩百一十', 210],
  ])('%s → %i', (text, expected) => {
    expect(parseChineseNumber(text)).toBe(expected);
  });

  it('無法解析時回傳 null', () => {
    expect(parseChineseNumber('四二')).toBeNull();
    expect(parseChineseNumber('四a')).toBeNull();
    expect(parseChineseNumber('')).toBeNull();
  });
});

describe('parseNumber / buildArticleNo', () => {
  it('全形數字、前導零都轉成一般數字', () => {
    expect(parseNumber('４２')).toBe('42');
    expect(parseNumber('042')).toBe('42');
  });

  it('零不是有效條號', () => {
    expect(parseNumber('零')).toBeNull();
  });

  it('「之 N」轉成 X-N', () => {
    expect(buildArticleNo('9', '1')).toBe('9-1');
    expect(buildArticleNo('三十二', '一')).toBe('32-1');
    expect(buildArticleNo('42', undefined)).toBe('42');
  });
});

describe('articleKey', () => {
  it('格式與評測集相同', () => {
    expect(articleKey('勞動基準法', '42')).toBe('勞動基準法:42');
  });
});

describe('parseArticleOnlyQuery', () => {
  it.each([
    ['第 42 條', null, '42'],
    ['第42條', null, '42'],
    ['42', null, '42'],
    ['第四十二條', null, '42'],
    ['第 32-1 條', null, '32-1'],
    ['第9條之1', null, '9-1'],
    ['勞基法 42', '勞動基準法', '42'],
    ['勞基法第 42 條？', '勞動基準法', '42'],
    ['勞動基準法第三十八條', '勞動基準法', '38'],
    ['勞工請假規則第 9-1 條', '勞工請假規則', '9-1'],
    ['  勞工請假規則 9之1  ', '勞工請假規則', '9-1'],
  ])('「%s」→ %s 第 %s 條', (input, lawName, articleNo) => {
    const result = parseArticleOnlyQuery(input);
    expect(result?.articleNo).toBe(articleNo);
    expect(result?.law?.name ?? null).toBe(lawName);
  });

  it.each(['第 42 條是什麼意思', '特休有幾天', '三', '勞基法', '第 9-1 條之 2', '加班費怎麼算'])('「%s」不是只有條號', (input) => {
    expect(parseArticleOnlyQuery(input)).toBeNull();
  });
});

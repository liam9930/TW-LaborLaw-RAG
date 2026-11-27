import { findLaw, LAW_NAME_PATTERN, type LawSource } from '@/lib/laws';

/** 條號的唯一鍵，格式與評測集相同，例如「勞動基準法:42」「勞工請假規則:9-1」。 */
export function articleKey(lawName: string, articleNo: string): string {
  return `${lawName}:${articleNo}`;
}

/** 數字：半形、全形阿拉伯數字，或中文數字（一、十二、四十二、一百零五）。 */
export const NUMBER_PATTERN = '[0-9０-９]+|[零〇一二兩三四五六七八九十百千]+';

const CHINESE_DIGITS: Readonly<Record<string, number>> = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const CHINESE_UNITS: Readonly<Record<string, number>> = { 十: 10, 百: 100, 千: 1000 };

/** 中文數字轉成整數（支援到千位），無法解析時回傳 null。例如「四十二」→ 42、「十」→ 10、「一百零五」→ 105。 */
export function parseChineseNumber(text: string): number | null {
  if (text === '') return null;
  let total = 0;
  let digit: number | null = null;
  for (const char of text) {
    if (char in CHINESE_DIGITS) {
      if (CHINESE_DIGITS[char] === 0 && digit === null) continue; // 位數之間的「零」，例如「一百零五」
      if (digit !== null) return null; // 兩個數字相連，例如「四二」
      digit = CHINESE_DIGITS[char];
    } else if (char in CHINESE_UNITS) {
      total += (digit ?? 1) * CHINESE_UNITS[char];
      digit = null;
    } else {
      return null;
    }
  }
  return total + (digit ?? 0);
}

/** 把一段數字（阿拉伯或中文）轉成整數字串，無法解析時回傳 null。 */
export function parseNumber(text: string): string | null {
  const ascii = text.normalize('NFKC');
  if (/^[0-9]+$/.test(ascii)) return String(Number.parseInt(ascii, 10));
  const value = parseChineseNumber(text);
  return value === null || value === 0 ? null : String(value);
}

/** 組合主條號與「之 N」，例如 ("9", "1") → "9-1"。 */
export function buildArticleNo(main: string, sub: string | undefined): string | null {
  const mainNo = parseNumber(main);
  if (mainNo === null) return null;
  if (sub === undefined) return mainNo;
  const subNo = parseNumber(sub);
  return subNo === null ? null : `${mainNo}-${subNo}`;
}

export interface ArticleOnlyQuery {
  /** 輸入裡有寫法規名稱時才有值；沒寫時要到每一部收錄的法規找 */
  law: LawSource | null;
  articleNo: string;
}

const ARTICLE_ONLY_PATTERN = new RegExp(`^(${LAW_NAME_PATTERN})?\\s*(第)?\\s*(${NUMBER_PATTERN})(?:\\s*[-－之]\\s*(${NUMBER_PATTERN}))?\\s*(條)?(?:\\s*之\\s*(${NUMBER_PATTERN}))?$`, 'u');

/**
 * 判斷輸入是不是「只有條號」，例如「第 42 條」「勞基法 42」「勞工請假規則第9條之1」。
 * 是的話回傳條號，可以不呼叫 LLM 直接回條文（PLAN.md §5.4）；帶有問題的輸入（「第 42 條是什麼意思」）回傳 null。
 */
export function parseArticleOnlyQuery(input: string): ArticleOnlyQuery | null {
  const trimmed = input.trim().replace(/[\s?？。.!！]+$/u, '');
  const match = ARTICLE_ONLY_PATTERN.exec(trimmed);
  if (!match) return null;

  const [, lawName, ordinal, main, dashSub, articleSuffix, trailingSub] = match;
  if (dashSub !== undefined && trailingSub !== undefined) return null;
  // 只有一個中文數字（例如「三」）太模糊，至少要有法規名稱、「第」或「條」
  const isArabic = /^[0-9０-９]+$/.test(main);
  if (!isArabic && lawName === undefined && ordinal === undefined && articleSuffix === undefined) return null;

  const articleNo = buildArticleNo(main, dashSub ?? trailingSub);
  if (articleNo === null) return null;
  return { law: lawName === undefined ? null : (findLaw(lawName) ?? null), articleNo };
}

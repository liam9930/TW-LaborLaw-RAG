import type { Citation } from '@/lib/citations';

/**
 * 數字檢查（PLAN.md §6.1，2026-12-03 第一階段：只離線評估，線上還沒用）：
 * 回答裡帶單位的數字（「十四日」「8 小時」「二分之一」），如果這句引用的條文原文裡都找不到同樣的數字和單位，就標出來。
 * 用來抓「條號對、內容錯」的一部分（例如婚假八日寫成十四日）。這裡是純函式。
 */

export interface NumberMention {
  start: number;
  end: number;
  text: string;
  /** 正規化後的值與單位，例如「十四日」→「14日」、「二分之一」→「1/2」 */
  canonical: string;
}

const CHINESE_DIGITS: Readonly<Record<string, number>> = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const SMALL_UNITS: Readonly<Record<string, number>> = { 十: 10, 百: 100, 千: 1000 };

/** 中文數字轉成整數（支援到萬位），無法解析時回傳 null。例如「二萬八千五百九十」→ 28590。 */
export function parseChineseAmount(text: string): number | null {
  if (text === '') return null;
  let total = 0;
  let section = 0;
  let digit: number | null = null;
  for (const char of text) {
    if (char in CHINESE_DIGITS) {
      if (CHINESE_DIGITS[char] === 0) {
        if (digit !== null) return null;
        continue;
      }
      if (digit !== null) return null;
      digit = CHINESE_DIGITS[char];
    } else if (char in SMALL_UNITS) {
      section += (digit ?? 1) * SMALL_UNITS[char];
      digit = null;
    } else if (char === '萬') {
      total += (section + (digit ?? 0) || 1) * 10000;
      section = 0;
      digit = null;
    } else {
      return null;
    }
  }
  return total + section + (digit ?? 0);
}

/** 阿拉伯數字（可有千分位、小數）或中文數字轉成字串，無法解析時回傳 null。 */
function parseValue(text: string): string | null {
  const ascii = text.normalize('NFKC').replace(/[,，]/g, '');
  if (/^[0-9]+(?:\.[0-9]+)?$/.test(ascii)) return String(Number(ascii));
  const value = parseChineseAmount(text);
  return value === null ? null : String(value);
}

/** 同義單位統一寫法 */
const UNIT_ALIASES: Readonly<Record<string, string>> = {
  天: '日',
  工作天: '日',
  個工作天: '日',
  個工作日: '日',
  工作日: '日',
  星期: '週',
  周: '週',
  個星期: '週',
  個月: '月',
  小時: '小時',
  鐘頭: '小時',
  個小時: '小時',
  '%': '%',
  '％': '%',
};

const NUM = '[0-9０-９][0-9０-９,，]*(?:[.．][0-9０-９]+)?|[零〇一二兩三四五六七八九十百千萬]+';
const UNIT = '個工作天|個工作日|工作天|工作日|個星期|個小時|個月|小時|鐘頭|星期|分鐘|日|天|週|周|月|年|歲|倍|元|%|％';
const MENTION_PATTERN = new RegExp(`(?<fracBase>${NUM})\\s*分之\\s*(?<fracPart>${NUM})|(?<value>${NUM})\\s*(?<unit>${UNIT})`, 'gu');

/** 找出文字裡帶單位的數字與分數（「百分之六」算 6%）；「第 X」開頭的序數不算。 */
export function extractNumbers(text: string): NumberMention[] {
  const mentions: NumberMention[] = [];
  for (const match of text.matchAll(MENTION_PATTERN)) {
    const start = match.index;
    if (/第\s*$/u.test(text.slice(Math.max(0, start - 2), start))) continue;
    const groups = match.groups ?? {};
    let canonical: string | null = null;
    if (groups.fracBase !== undefined) {
      const part = parseValue(groups.fracPart);
      if (groups.fracBase === '百') canonical = part === null ? null : `${part}%`;
      else {
        const base = parseValue(groups.fracBase);
        canonical = base === null || part === null ? null : `${part}/${base}`;
      }
    } else {
      const value = parseValue(groups.value);
      canonical = value === null ? null : `${value}${UNIT_ALIASES[groups.unit] ?? groups.unit}`;
    }
    if (canonical !== null) mentions.push({ start, end: start + match[0].length, text: match[0], canonical });
  }
  return mentions;
}

export interface NumberIssue extends NumberMention {
  /** 這句引用、但原文裡都找不到這個數字的條號鍵 */
  articleKeys: string[];
}

/** 句子的界線：句號、問號、驚嘆號、分號與換行 */
const SENTENCE_PATTERN = /[^。！？；\n]+[。！？；]?/gu;

/** 這句有計算（乘、合計），數字可能是算出來的，不檢查 */
const CALCULATION_PATTERN = /[×xX*＊=＝]|乘以|合計|共計|總計|加總|換算|計算後|相當於/u;

/** 數字也可能來自勞動部問答或函釋，句子有引用它們時不檢查 */
const OTHER_SOURCE_PATTERN = /勞動部(?:問答|函釋)\s*[A-Z]/u;

/**
 * 逐句檢查：句子有通過檢查的條號引用時，句中每個帶單位的數字都要出現在其中一條引用條文的原文裡，找不到的列為問題。
 * 沒有條號引用、引用了問答或函釋、或有計算的句子不檢查。articleContents 是「條號鍵 → 條文原文」。
 */
export interface NumberCheckResult {
  /** 實際比對過的數字個數（通過的加上找不到的） */
  checked: number;
  issues: NumberIssue[];
}

export function checkNumbers(answer: string, citations: readonly Citation[], articleContents: ReadonlyMap<string, string>): NumberCheckResult {
  const issues: NumberIssue[] = [];
  let checked = 0;
  const contentNumbers = new Map<string, Set<string>>();
  const numbersOf = (key: string) => {
    let numbers = contentNumbers.get(key);
    if (numbers === undefined) {
      numbers = new Set(extractNumbers(articleContents.get(key) ?? '').map((mention) => mention.canonical));
      contentNumbers.set(key, numbers);
    }
    return numbers;
  };

  for (const sentence of answer.matchAll(SENTENCE_PATTERN)) {
    const sentenceStart = sentence.index;
    const sentenceEnd = sentenceStart + sentence[0].length;
    if (CALCULATION_PATTERN.test(sentence[0]) || OTHER_SOURCE_PATTERN.test(sentence[0])) continue;
    const inSentence = citations.filter((citation) => citation.start >= sentenceStart && citation.end <= sentenceEnd);
    const keys = [...new Set(inSentence.filter((citation) => citation.verified && citation.key !== null && articleContents.has(citation.key)).map((citation) => citation.key as string))];
    if (keys.length === 0) continue;

    for (const mention of extractNumbers(sentence[0])) {
      const start = sentenceStart + mention.start;
      const end = sentenceStart + mention.end;
      if (inSentence.some((citation) => start < citation.end && end > citation.start)) continue;
      checked += 1;
      if (keys.some((key) => numbersOf(key).has(mention.canonical))) continue;
      issues.push({ ...mention, start, end, articleKeys: keys });
    }
  }
  return { checked, issues };
}

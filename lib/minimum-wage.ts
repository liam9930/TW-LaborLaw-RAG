import type { WageNotice } from '@/lib/chat-types';

/**
 * 勞動部最低工資公告（PLAN.md §8 第 14 步）的純函式：驗證人工整理的資料、依日期挑選、判斷要不要帶出、prompt 格式、引用檢查。
 * 金額是勞動部每年公告的，不在條文裡；資料只能來自 data/minimum-wage.json（照勞動部頁面原文人工填寫）。
 */

/** data/minimum-wage.json 的一筆：一次調整。 */
export interface MinimumWageEntry {
  /** 2024 年起叫「最低工資」（最低工資法施行），之前叫「基本工資」 */
  name: '最低工資' | '基本工資';
  /** 勞動部發布日期 YYYY-MM-DD */
  announcedOn: string;
  /** 生效日 YYYY-MM-DD */
  effectiveOn: string;
  /** 每月（元） */
  monthly: number;
  /** 每小時（元） */
  hourly: number;
  /** 勞動部頁面，必須是 https://www.mol.gov.tw/ 開頭 */
  sourceUrl: string;
  /** 人工對照勞動部頁面核對的日期 YYYY-MM-DD */
  checkedAt: string;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const NAMES: readonly string[] = ['最低工資', '基本工資'];

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isDate = (value: unknown): value is string => typeof value === 'string' && DATE_PATTERN.test(value) && !Number.isNaN(Date.parse(value));
const isAmount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0;

/** 驗證 data/minimum-wage.json，依生效日排序後回傳。格式不符時丟出錯誤。 */
export function parseMinimumWageData(raw: unknown): MinimumWageEntry[] {
  if (!Array.isArray(raw)) throw new Error('minimum-wage.json 必須是陣列');
  const entries = raw.map((item: unknown, index): MinimumWageEntry => {
    const where = `minimum-wage.json 第 ${index} 筆`;
    if (!isRecord(item)) throw new Error(`${where}必須是物件`);
    const { name, announcedOn, effectiveOn, monthly, hourly, sourceUrl, checkedAt } = item;
    if (typeof name !== 'string' || !NAMES.includes(name)) throw new Error(`${where}的 name 必須是最低工資或基本工資`);
    if (!isDate(announcedOn) || !isDate(effectiveOn) || !isDate(checkedAt)) throw new Error(`${where}的日期格式不符（YYYY-MM-DD）`);
    if (!isAmount(monthly) || !isAmount(hourly)) throw new Error(`${where}的金額必須是正整數`);
    if (typeof sourceUrl !== 'string' || !sourceUrl.startsWith('https://www.mol.gov.tw/')) throw new Error(`${where}不是勞動部網址`);
    if (effectiveOn < announcedOn) throw new Error(`${where}的生效日早於發布日期`);
    return { name: name as MinimumWageEntry['name'], announcedOn, effectiveOn, monthly, hourly, sourceUrl, checkedAt };
  });
  const sorted = [...entries].sort((a, b) => a.effectiveOn.localeCompare(b.effectiveOn));
  for (let index = 1; index < sorted.length; index++) {
    if (sorted[index].effectiveOn === sorted[index - 1].effectiveOn) throw new Error(`minimum-wage.json 有兩筆生效日都是 ${sorted[index].effectiveOn}`);
  }
  return sorted;
}

export const WAGE_LABELS = ['A', 'B'] as const;

/**
 * 依今天（台灣時間 YYYY-MM-DD）挑出要送的公告：現在生效的那一筆（代號 A），以及已經發布、還沒生效的下一筆（代號 B，沒有就不送）。
 * entries 要先經過 parseMinimumWageData（已排序）。
 */
export function selectWageNotices(entries: readonly MinimumWageEntry[], today: string): WageNotice[] {
  const announced = entries.filter((entry) => entry.announcedOn <= today);
  const current = announced.findLast((entry) => entry.effectiveOn <= today);
  const upcoming = announced.find((entry) => entry.effectiveOn > today);
  const picked: Omit<WageNotice, 'label'>[] = [];
  if (current) picked.push({ ...current, status: 'current' });
  if (upcoming) picked.push({ ...upcoming, status: 'upcoming' });
  return picked.map((notice, index) => ({ ...notice, label: WAGE_LABELS[index] }));
}

/** 問題提到這些詞才帶出公告。「時薪」「月薪」不算（2026-12-08 使用者決定），避免「加班費的時薪怎麼算」也帶出。 */
const WAGE_KEYWORD_PATTERN = /最低工資|基本工資|最低薪資/;

/** 檢索到這些條文時也帶出公告（最低工資法任一條、勞基法第 21 條） */
const WAGE_LAW_NAME = '最低工資法';
const WAGE_ARTICLE_KEYS: ReadonlySet<string> = new Set(['勞動基準法:21']);

/** 要不要帶出最低工資公告：問題提到最低工資，或這一輪檢索到最低工資法、勞基法第 21 條（articleKeys 是「法規全名:條號」）。 */
export function wantsMinimumWage(question: string, articleKeys: readonly string[]): boolean {
  return WAGE_KEYWORD_PATTERN.test(question) || articleKeys.some((key) => key.startsWith(`${WAGE_LAW_NAME}:`) || WAGE_ARTICLE_KEYS.has(key));
}

/** 金額加千分位，例如 29500 →「29,500」。 */
export function formatAmount(amount: number): string {
  return String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 一筆公告的白話內容，例如「2026-01-01 起，每月最低工資 29,500 元，每小時最低工資 196 元」。卡片、預覽、prompt 共用。 */
export function describeWageNotice(notice: Pick<WageNotice, 'name' | 'effectiveOn' | 'monthly' | 'hourly'>): string {
  return `${notice.effectiveOn} 起，每月${notice.name} ${formatAmount(notice.monthly)} 元，每小時${notice.name} ${formatAmount(notice.hourly)} 元`;
}

export const WAGE_STATUS_TEXT: Readonly<Record<WageNotice['status'], string>> = { current: '現在生效', upcoming: '已公告、尚未生效' };

/** 公告在 prompt 中的格式。 */
export function formatWageNotice(notice: WageNotice): string {
  return `[勞動部公告 ${notice.label}]${WAGE_STATUS_TEXT[notice.status]}：${describeWageNotice(notice)}（勞動部 ${notice.announcedOn} 發布）`;
}

/** prompt 的公告區塊；附上今天的日期，讓模型分得出現在生效和之後才生效的金額。沒有公告時回空字串。 */
export function formatWageBlock(notices: readonly WageNotice[], today: string): string {
  if (notices.length === 0) return '';
  return `勞動部最低工資公告（今天是 ${today}）：\n${notices.map(formatWageNotice).join('\n')}`;
}

/**
 * 兩組公告是否相同（代號、狀態、生效日、金額都一樣）。熱門問題預先產生的回答帶的公告和今天挑出的不同時
 * （過了生效日、或加了新的一筆），就不用預存的回答（PLAN.md §8 第 14 步）。
 */
export function sameWageNotices(a: readonly WageNotice[], b: readonly WageNotice[]): boolean {
  const key = (notice: WageNotice) => [notice.label, notice.status, notice.name, notice.effectiveOn, notice.monthly, notice.hourly].join('|');
  return a.length === b.length && a.every((notice, index) => key(notice) === key(b[index]));
}

/** 回答中的公告標註，例如「（勞動部公告 A）」。 */
export interface WageCitation {
  start: number;
  end: number;
  text: string;
  label: string;
  /** 代號是這一輪送進 prompt 的公告 */
  verified: boolean;
}

const WAGE_CITATION_PATTERN = /勞動部公告\s*([A-Z])/g;

export function findWageCitations(answer: string, labels: ReadonlySet<string>): WageCitation[] {
  return [...answer.matchAll(WAGE_CITATION_PATTERN)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
    text: match[0],
    label: match[1],
    verified: labels.has(match[1]),
  }));
}

/**
 * 忘記加下一年資料的提醒（PLAN.md §8 第 14 步）：每年 11 月起，還沒有下一年 1 月 1 日生效的資料就回傳提醒文字。
 * 只給同步腳本印警告，不寫成會依日期失敗的測試。
 */
export function missingNextYearReminder(entries: readonly MinimumWageEntry[], today: string): string | null {
  const [year, month] = today.split('-').map(Number);
  if (month < 11) return null;
  const nextYearStart = `${year + 1}-01-01`;
  if (entries.some((entry) => entry.effectiveOn === nextYearStart)) return null;
  return `data/minimum-wage.json 還沒有 ${nextYearStart} 生效的最低工資：勞動部通常 9–10 月公告，請到勞動部「歷年最低工資/基本工資調整」頁面核對後加上（沒有調整就不用加）。`;
}

import { LAWS } from '@/lib/laws';

/**
 * 勞動部說明連結（PLAN.md §5.5）：只能來自人工整理的 data/official-links.json，
 * 只顯示連結，不把勞動部頁面的內容送進 LLM。
 */
export interface OfficialLink {
  title: string;
  url: string;
  /** 人工確認可以開啟的日期，格式 YYYY-MM-DD */
  checkedAt: string;
}

/** 條號鍵（例如「勞工請假規則:9-1」）→ 連結 */
export type OfficialLinkTable = Readonly<Record<string, readonly OfficialLink[]>>;

const KEY_PATTERN = new RegExp(`^(${LAWS.map((law) => law.name).join('|')}):\\d+(?:-\\d+)?$`);
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** 驗證對照表格式；只接受勞動部網站（https://www.mol.gov.tw/）的網址。格式不符時丟出錯誤。 */
export function parseOfficialLinks(raw: unknown): OfficialLinkTable {
  if (!isRecord(raw)) throw new Error('official-links.json 必須是物件');
  const table: Record<string, OfficialLink[]> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key.startsWith('$')) continue; // 「$comment」之類的說明欄位
    if (!KEY_PATTERN.test(key)) throw new Error(`official-links.json 的條號格式不符：${key}`);
    if (!Array.isArray(value)) throw new Error(`official-links.json 的 ${key} 必須是陣列`);
    table[key] = value.map((link: unknown, index) => {
      if (!isRecord(link) || typeof link.title !== 'string' || typeof link.url !== 'string' || typeof link.checkedAt !== 'string') {
        throw new Error(`official-links.json 的 ${key}[${index}] 缺少 title、url 或 checkedAt`);
      }
      if (!link.url.startsWith('https://www.mol.gov.tw/')) throw new Error(`official-links.json 的 ${key}[${index}] 不是勞動部網址：${link.url}`);
      if (!DATE_PATTERN.test(link.checkedAt)) throw new Error(`official-links.json 的 ${key}[${index}] checkedAt 格式不符：${link.checkedAt}`);
      return { title: link.title, url: link.url, checkedAt: link.checkedAt };
    });
  }
  return table;
}

export function linksFor(table: OfficialLinkTable, key: string): OfficialLink[] {
  return [...(table[key] ?? [])];
}

/** 這一輪檢索結果的勞動部連結，只列有連結的條文。 */
export function linksForKeys(table: OfficialLinkTable, keys: readonly string[]): Record<string, OfficialLink[]> {
  return Object.fromEntries(keys.map((key) => [key, linksFor(table, key)] as const).filter(([, links]) => links.length > 0));
}

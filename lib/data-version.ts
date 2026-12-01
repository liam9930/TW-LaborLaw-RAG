import type { LawSource } from '@/lib/laws';

/** 資料庫 law_versions() 回傳的一列。 */
export interface LawVersionRow {
  law_code: string;
  law_name: string;
  law_modified_at: string | null;
  article_count: number;
}

/** 說明頁「資料版本」表格的一列。 */
export interface LawVersion {
  code: string;
  name: string;
  /** 最後修正日期（YYYY-MM-DD）；資料庫沒有這部法規或沒有日期時為 null */
  modifiedAt: string | null;
  articleCount: number;
}

export interface DataVersion {
  laws: LawVersion[];
  /** 最近一次正式同步法規的日期（台灣時間 YYYY-MM-DD）；沒有紀錄時為 null */
  lawsCheckedAt: string | null;
}

/** 依 LAWS 的順序排出各法規的版本；資料庫沒有的法規也列出來（日期為 null），不在 LAWS 裡的忽略。 */
export function buildLawVersions(rows: readonly LawVersionRow[], laws: readonly LawSource[]): LawVersion[] {
  const byCode = new Map(rows.map((row) => [row.law_code, row]));
  return laws.map((law) => {
    const row = byCode.get(law.code);
    return { code: law.code, name: law.name, modifiedAt: row?.law_modified_at ?? null, articleCount: row?.article_count ?? 0 };
  });
}

/** 把時間轉成台灣時間的日期 YYYY-MM-DD；無法解析時回傳 null。 */
export function toTaipeiDate(timestamp: string | null | undefined): string | null {
  if (!timestamp) return null;
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  // en-CA 的日期格式就是 YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/**
 * 歐噴資料集 `tw.gov.moj~ref~law`（全國法規資料庫-中文法規）的一筆法規。
 * 只列出切分與同步會用到的欄位，格式說明見 PLAN.md §4.1。
 */
export interface LawRecord {
  /** 法規代碼（法務部 pcode），例如 "N0030001" */
  LawID: string;
  /** 法規名稱，例如「勞動基準法」 */
  LawName: string;
  /** 法規異動日期，格式 "YYYYMMDD" */
  LawModifiedDate: string;
  /** 廢止註記，未廢止為空字串 */
  LawAbandonNote: string;
  /** 全部條文，一整段純文字（條與條之間用 \n，項與項之間用 \r\n） */
  LawArticles: string;
}

const REQUIRED_STRING_FIELDS = ['LawID', 'LawName', 'LawModifiedDate', 'LawAbandonNote', 'LawArticles'] as const;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isLawRecord(value: unknown): value is LawRecord {
  if (!isObject(value)) return false;
  return REQUIRED_STRING_FIELDS.every((field) => typeof value[field] === 'string');
}

/**
 * 從歐噴 records API 的回應（`{ total, records: [...] }`）取出法規。
 * 欄位缺漏或型別不符時直接丟出錯誤，避免格式變動時悄悄寫進錯誤資料。
 */
export function parseLawRecords(response: unknown): LawRecord[] {
  if (!isObject(response) || !Array.isArray(response.records)) {
    throw new Error('歐噴回應格式不符：缺少 records 陣列');
  }
  return response.records.map((record: unknown, index: number) => {
    if (!isLawRecord(record)) {
      throw new Error(`歐噴回應格式不符：第 ${index} 筆缺少必要欄位（${REQUIRED_STRING_FIELDS.join('、')}）`);
    }
    return record;
  });
}

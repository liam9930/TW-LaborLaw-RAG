import { parseLawRecords, type LawRecord } from '@/lib/law-record';

const BASE_URL = 'https://data.openfun.tw/api/v1';
const LAW_DATASET = 'tw.gov.moj~ref~law';

export interface FetchedLaw {
  record: LawRecord;
  /** API 原始回應，同步時存檔保留 */
  raw: unknown;
}

/**
 * 從歐噴「全國法規資料庫-中文法規」抓一部法規（PLAN.md §4.1）。
 * 只能在 server 端或離線腳本使用：token 不可外流。
 */
export async function fetchLaw(lawCode: string, token: string): Promise<FetchedLaw> {
  const url = new URL(`${BASE_URL}/datasets/${LAW_DATASET}/records`);
  url.searchParams.set('LawID', lawCode);

  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) {
    throw new Error(`歐噴 API 回應 ${response.status}（${lawCode}）`);
  }

  const raw: unknown = await response.json();
  const records = parseLawRecords(raw);
  if (records.length !== 1 || records[0].LawID !== lawCode) {
    throw new Error(`歐噴 API 回傳的法規數量或代碼不符（${lawCode}，共 ${records.length} 筆）`);
  }
  return { record: records[0], raw };
}

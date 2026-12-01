/**
 * 抓勞動部函釋（PLAN.md §8 第 10 步）：勞動法令查詢系統 → 收錄法規的每一條 → 相關函釋清單 → 函釋詳細頁。
 * 每個請求間隔 1 秒（createPageLoader）。條文清單與函釋清單每次重抓（才拿得到新函釋與「廢」的標記），
 * 函釋詳細頁抓過就用快取（公文內容不會改）。
 */
import {
  INTERP_MODES,
  interpDetailPath,
  interpListPath,
  isEmptyDetail,
  isErrorPage,
  MOL_LAW_IDS,
  MOL_LAW_ORIGIN,
  parseInterpDetail,
  parseInterpList,
  type InterpDetail,
  type InterpListItem,
  type InterpMode,
} from '@/lib/mol-interp';
import { createPageLoader, type CacheMode } from './mol-faq-source';

export interface InterpSourceOptions {
  cacheDir: string;
  /** 條文的函釋清單：refresh（同步）或 prefer-cache（用已下載的頁面） */
  listMode: CacheMode;
  /**
   * 要抓的法規與條號（用資料庫裡收錄的條文）。勞動法令查詢系統的「所有條文」頁對勞工請假規則、最低工資法會回錯誤頁，
   * 所以不從那裡取條號。
   */
  articleNosByLaw: Readonly<Record<string, readonly string[]>>;
}

export interface LoadedInterp {
  detail: InterpDetail;
  /** 在同一文號查詢結果中的序號（組固定連結用） */
  recordNo: number;
  /** 文號查詢的類別（「令」是 007） */
  mode: InterpMode;
}

export interface InterpSourceResult {
  interps: LoadedInterp[];
  /** 清單上標「廢」、不抓詳細頁的函釋 */
  abolishedCount: number;
  /** 清單上的連結總數（同一筆函釋會掛在多條） */
  linkCount: number;
}

type PageLoader = (name: string, path: string) => Promise<string>;

/** 掛在某條文的所有函釋（翻完每一頁）。 */
async function loadArticleInterps(loadList: PageLoader, lawId: string, articleNo: string): Promise<InterpListItem[]> {
  const items: InterpListItem[] = [];
  for (let page = 1; ; page++) {
    const parsed = parseInterpList(await loadList(`list-${lawId}-${articleNo}-${page}`, interpListPath(lawId, articleNo, page)));
    items.push(...parsed.items);
    if (page >= parsed.pageCount || parsed.items.length === 0) return items;
  }
}

/** 快取檔名用的短雜湊（字別有中文與括號） */
const shortHash = (text: string) => {
  let hash = 0x811c9dc5;
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
  return hash.toString(36);
};

/** 用字別與文號抓詳細頁：依序試各類別；同一字別文號有多筆時，找發文日期相同的那一筆。 */
async function loadDetail(loadDetailPage: PageLoader, item: InterpListItem): Promise<LoadedInterp> {
  for (const mode of INTERP_MODES) {
    const suffix = `-${shortHash(item.designation)}${mode ? `-m${mode}` : ''}`;
    const firstHtml = await loadDetailPage(`detail-${item.number}${suffix}-1`, interpDetailPath(item.designation, item.number, 1, mode));
    if (isEmptyDetail(firstHtml)) continue;
    const first = parseInterpDetail(firstHtml);
    if (first.issuedOn === item.issuedOn) return { detail: first, recordNo: 1, mode };
    for (let recordNo = 2; recordNo <= first.recordCount; recordNo++) {
      const detail = parseInterpDetail(await loadDetailPage(`detail-${item.number}${suffix}-${recordNo}`, interpDetailPath(item.designation, item.number, recordNo, mode)));
      if (detail.issuedOn === item.issuedOn) return { detail, recordNo, mode };
    }
  }
  throw new Error(`用字別「${item.designation}」與文號 ${item.number} 找不到發文日期 ${item.issuedOn ?? '?'} 的函釋（${item.docNo}）`);
}

export async function loadInterps(options: InterpSourceOptions): Promise<InterpSourceResult> {
  const loadList = createPageLoader(options.cacheDir, options.listMode, MOL_LAW_ORIGIN, isErrorPage);
  const loadDetailPage = createPageLoader(options.cacheDir, options.listMode === 'offline' ? 'offline' : 'prefer-cache', MOL_LAW_ORIGIN, isErrorPage);

  // 1. 每部法規的每一條 → 相關函釋清單，依「發文日期:文號」去重
  const byId = new Map<string, InterpListItem>();
  let linkCount = 0;
  for (const [lawName, articleNos] of Object.entries(options.articleNosByLaw)) {
    const lawId = MOL_LAW_IDS[lawName];
    if (!lawId) throw new Error(`沒有 ${lawName} 在勞動法令查詢系統的代碼（lib/mol-interp.ts 的 MOL_LAW_IDS）`);
    let lawLinks = 0;
    for (const articleNo of articleNos) {
      const items = await loadArticleInterps(loadList, lawId, articleNo);
      lawLinks += items.length;
      for (const item of items) {
        const id = `${item.issuedOn ?? ''}:${item.number}`;
        const seen = byId.get(id);
        // 任何一條的清單標「廢」就當作廢止
        byId.set(id, seen ? { ...seen, abolished: seen.abolished || item.abolished } : item);
      }
    }
    linkCount += lawLinks;
    console.log(`${lawName}：${articleNos.length} 條，相關函釋連結 ${lawLinks} 筆（累計不重複 ${byId.size} 筆）`);
  }

  // 2. 沒廢止的才抓詳細頁
  const active = [...byId.values()].filter((item) => !item.abolished && item.number !== '');
  console.log(`不重複 ${byId.size} 筆，廢止 ${byId.size - active.length} 筆；抓 ${active.length} 筆詳細頁（已下載的用快取）`);
  const interps: LoadedInterp[] = [];
  for (const [index, item] of active.entries()) {
    interps.push(await loadDetail(loadDetailPage, item));
    if ((index + 1) % 100 === 0) console.log(`  詳細頁 ${index + 1}/${active.length}`);
  }
  return { interps, abolishedCount: byId.size - active.length, linkCount };
}

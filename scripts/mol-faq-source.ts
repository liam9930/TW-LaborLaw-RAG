/**
 * 抓勞動部常見問答（列表與單題頁面）。pnpm sync:faq 與 pnpm eval:questions 共用；頁面快取的 loader 也給 pnpm sync:interp 用。
 * 每個請求間隔 1 秒，避免造成勞動部網站負擔。
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { MOL_FAQ_CATEGORIES, MOL_ORIGIN, parseFaqLinks, parseFaqListTotal, parseFaqPage, type MolFaqEntry, type MolFaqLink } from '@/lib/mol-faq';

/** 每頁筆數：第一輪用 40（網站上限）；湊不滿就換別的筆數重抓，排序不穩定時不同的切法會露出不同的題目 */
const PAGE_SIZES = [40, 30, 20, 10] as const;
const REQUEST_DELAY_MS = 1_000;
const ERROR_RETRIES = 3;
const ERROR_RETRY_DELAY_MS = 5_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function fetchText(origin: string, path: string): Promise<string> {
  await sleep(REQUEST_DELAY_MS);
  const response = await fetch(`${origin}${path}`, { headers: { 'user-agent': 'Mozilla/5.0' } });
  if (!response.ok) throw new Error(`抓取 ${path} 失敗：HTTP ${response.status}`);
  return response.text();
}

export type CacheMode = 'refresh' | 'prefer-cache' | 'offline';

/**
 * 讀寫頁面快取：
 * - refresh：一律重新下載並覆寫快取（同步用，才拿得到勞動部的更新）
 * - prefer-cache：有快取就用，沒有才下載（產生評測題目用）
 * - offline：只用快取
 */
export function createPageLoader(
  cacheDir: string,
  mode: CacheMode,
  origin: string = MOL_ORIGIN,
  /** 對方回了錯誤頁（HTTP 200）時回傳 true：不存快取，稍等後重試 */
  isErrorPage: (html: string) => boolean = () => false,
): (name: string, path: string) => Promise<string> {
  return async (name, path) => {
    const file = `${cacheDir}/${name}.html`;
    if (mode !== 'refresh' && existsSync(file)) return readFile(file, 'utf8');
    if (mode === 'offline') throw new Error(`offline 但沒有快取：${file}`);
    await mkdir(cacheDir, { recursive: true });
    for (let attempt = 1; attempt <= ERROR_RETRIES; attempt++) {
      const html = await fetchText(origin, path);
      if (!isErrorPage(html)) {
        await writeFile(file, html, 'utf8');
        return html;
      }
      console.warn(`  ${path} 回了錯誤頁（第 ${attempt} 次），稍等後重試`);
      await sleep(ERROR_RETRY_DELAY_MS * attempt);
    }
    throw new Error(`抓取 ${path} 失敗：重試 ${ERROR_RETRIES} 次都是錯誤頁`);
  };
}

/**
 * 抓列表上全部問答的連結。勞動部列表的分頁排序不穩定（2026-12-31 發現）：同一題可能出現在兩頁、另一題一頁都沒出現，
 * 而且同樣的分頁重抓幾次都漏同樣幾題。所以照列表上「共 N 筆」算頁數，湊不滿就換每頁筆數整份重抓、合併，直到湊滿 N 筆
 * （2026-12-31 實測：40 筆一頁只有 151–153 題，加上 30、20、10 筆一頁合起來剛好 158 題）。
 * complete：湊不滿就丟錯（同步用，避免把還在網站上的問答當成下架刪掉）；false 時只抓一輪、湊不滿只印警告（評測工具讀舊快取用）。
 */
async function loadLinks(loadPage: (name: string, path: string) => Promise<string>, complete: boolean): Promise<MolFaqLink[]> {
  const byId = new Map<string, MolFaqLink>();
  for (const category of MOL_FAQ_CATEGORIES) {
    const listPath = (page: number, size: number) => `${category.path}?Page=${page}&PageSize=${size}`;
    // 第一輪（40 筆一頁）的檔名和以前一樣，評測工具讀得到舊快取；其他筆數另存
    const listName = (page: number, size: number) => `list-${category.id}-${size === PAGE_SIZES[0] ? '' : `ps${size}-`}${page}`;
    const found = new Map<string, MolFaqLink>();
    const first = await loadPage(listName(1, PAGE_SIZES[0]), listPath(1, PAGE_SIZES[0]));
    const total = parseFaqListTotal(first);
    if (total === null) throw new Error(`${category.name} 的列表頁格式不符：找不到「共 N 筆資料」`);
    for (const size of complete ? PAGE_SIZES : PAGE_SIZES.slice(0, 1)) {
      if (found.size >= total) break;
      for (let page = 1; page <= Math.ceil(total / size); page++) {
        const html = size === PAGE_SIZES[0] && page === 1 ? first : await loadPage(listName(page, size), listPath(page, size));
        for (const link of parseFaqLinks(html, category.path)) found.set(link.id, link);
      }
    }
    const message = `${category.name}：列表共 ${total} 題，抓到 ${found.size} 題`;
    if (found.size < total) {
      if (complete) throw new Error(`${message}，換每頁 ${PAGE_SIZES.join('、')} 筆重抓還是不齊，停止同步（不然會把漏抓的問答當成下架刪掉）`);
      console.warn(`${message}（沒有重抓）`);
    } else console.log(message);
    for (const [id, link] of found) byId.set(id, link);
  }
  return [...byId.values()].sort((a, b) => Number(a.id) - Number(b.id));
}

/** 抓全部分類的問答（列表 + 單題頁面）。complete 見 loadLinks；同步用 true，評測工具讀快取用 false。 */
export async function loadFaqEntries(loadPage: (name: string, path: string) => Promise<string>, { complete = true }: { complete?: boolean } = {}): Promise<MolFaqEntry[]> {
  const entries: MolFaqEntry[] = [];
  for (const link of await loadLinks(loadPage, complete)) entries.push({ ...link, ...parseFaqPage(await loadPage(link.id, link.path)) });
  return entries;
}

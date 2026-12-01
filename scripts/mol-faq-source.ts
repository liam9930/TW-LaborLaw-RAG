/**
 * 抓勞動部常見問答（列表與單題頁面）。pnpm sync:faq 與 pnpm eval:questions 共用；頁面快取的 loader 也給 pnpm sync:interp 用。
 * 每個請求間隔 1 秒，避免造成勞動部網站負擔。
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { MOL_FAQ_CATEGORIES, MOL_ORIGIN, parseFaqLinks, parseFaqPage, type MolFaqEntry, type MolFaqLink } from '@/lib/mol-faq';

const PAGE_SIZE = 40;
const MAX_LIST_PAGES = 20;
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

async function loadLinks(loadPage: (name: string, path: string) => Promise<string>): Promise<MolFaqLink[]> {
  const byId = new Map<string, MolFaqLink>();
  for (const category of MOL_FAQ_CATEGORIES) {
    const before = byId.size;
    for (let page = 1; page <= MAX_LIST_PAGES; page++) {
      const links = parseFaqLinks(await loadPage(`list-${category.id}-${page}`, `${category.path}?Page=${page}&PageSize=${PAGE_SIZE}`), category.path);
      const pageBefore = byId.size;
      for (const link of links) byId.set(link.id, link);
      if (links.length < PAGE_SIZE || byId.size === pageBefore) break; // 最後一頁（網站超過最後一頁時會重複顯示最後一頁）
    }
    console.log(`${category.name}：${byId.size - before} 題`);
  }
  return [...byId.values()].sort((a, b) => Number(a.id) - Number(b.id));
}

/** 抓全部分類的問答（列表 + 單題頁面）。 */
export async function loadFaqEntries(loadPage: (name: string, path: string) => Promise<string>): Promise<MolFaqEntry[]> {
  const entries: MolFaqEntry[] = [];
  for (const link of await loadLinks(loadPage)) entries.push({ ...link, ...parseFaqPage(await loadPage(link.id, link.path)) });
  return entries;
}

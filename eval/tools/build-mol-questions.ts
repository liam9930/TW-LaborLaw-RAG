/**
 * 從勞動部常見問答產生評測題目，寫回 eval/questions.json（PLAN.md §6.2）。
 *
 *   pnpm eval:questions             抓取還沒下載過的頁面（每頁間隔 1 秒），再重新產生題目
 *   pnpm eval:questions --offline   只用已下載的頁面
 *
 * 下載的頁面存在 eval/.cache/mol-faq/（不進版控）。自擬題（source: self）原樣保留。
 * 口語版在 eval/mol-colloquial.json，人工撰寫。
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chunkLaw } from '@/lib/chunk';
import { parseLawRecords } from '@/lib/law-record';
import { LAWS } from '@/lib/laws';
import { buildMolQuestions, MOL_FAQ_CATEGORIES, MOL_ORIGIN, parseFaqLinks, parseFaqPage, type MolEntry, type MolFaqLink } from './mol-faq';

const CACHE_DIR = 'eval/.cache/mol-faq';
const QUESTIONS_FILE = 'eval/questions.json';
const COLLOQUIAL_FILE = 'eval/mol-colloquial.json';
const PAGE_SIZE = 40;
const MAX_LIST_PAGES = 20;
const REQUEST_DELAY_MS = 1_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function fetchText(path: string): Promise<string> {
  const response = await fetch(`${MOL_ORIGIN}${path}`, { headers: { 'user-agent': 'Mozilla/5.0' } });
  if (!response.ok) throw new Error(`抓取 ${path} 失敗：HTTP ${response.status}`);
  return response.text();
}

/** 讀快取；沒有快取時（且不是 --offline）才下載。 */
async function cached(file: string, path: string, offline: boolean): Promise<string> {
  if (existsSync(file)) return readFile(file, 'utf8');
  if (offline) throw new Error(`--offline 但沒有快取：${file}`);
  await sleep(REQUEST_DELAY_MS);
  const html = await fetchText(path);
  await writeFile(file, html, 'utf8');
  return html;
}

async function loadLinks(offline: boolean): Promise<MolFaqLink[]> {
  const byId = new Map<string, MolFaqLink>();
  for (const category of MOL_FAQ_CATEGORIES) {
    const before = byId.size;
    for (let page = 1; page <= MAX_LIST_PAGES; page++) {
      const html = await cached(`${CACHE_DIR}/list-${category.id}-${page}.html`, `${category.path}?Page=${page}&PageSize=${PAGE_SIZE}`, offline);
      const links = parseFaqLinks(html, category.path);
      const pageBefore = byId.size;
      for (const link of links) byId.set(link.id, link);
      if (links.length < PAGE_SIZE || byId.size === pageBefore) break; // 最後一頁（網站超過最後一頁時會重複顯示最後一頁）
    }
    console.log(`${category.name}：${byId.size - before} 題`);
  }
  return [...byId.values()].sort((a, b) => Number(a.id) - Number(b.id));
}

async function loadValidKeys(): Promise<Set<string>> {
  const keys = new Set<string>();
  for (const law of LAWS) {
    const [record] = parseLawRecords(JSON.parse(await readFile(`fixtures/openfun-moj-law-${law.code}.json`, 'utf8')));
    for (const chunk of chunkLaw(record)) keys.add(`${chunk.lawName}:${chunk.articleNo}`);
  }
  return keys;
}

async function main(): Promise<void> {
  const offline = process.argv.includes('--offline');
  await mkdir(CACHE_DIR, { recursive: true });

  const links = await loadLinks(offline);
  const entries: MolEntry[] = [];
  for (const link of links) {
    const html = await cached(`${CACHE_DIR}/${link.id}.html`, link.path, offline);
    entries.push({ ...link, ...parseFaqPage(html) });
  }

  const colloquial = JSON.parse(await readFile(COLLOQUIAL_FILE, 'utf8')) as Record<string, string>;
  const { questions, excluded } = buildMolQuestions(entries, colloquial, await loadValidKeys());

  const existing = JSON.parse(await readFile(QUESTIONS_FILE, 'utf8')) as { q: string; source?: string; answerEval?: boolean }[];
  const self = existing.filter((question) => question.source === 'self');
  // 列入回答評測的勞動部題目是人工挑的，重新產生時保留
  const answerEval = new Set(existing.filter((question) => question.source !== 'self' && question.answerEval).map((question) => question.q));
  const merged = questions.map((question) => (answerEval.has(question.q) ? { ...question, answerEval: true } : question));
  await writeFile(QUESTIONS_FILE, `${JSON.stringify([...self, ...merged], null, 2)}\n`, 'utf8');

  const count = (type: string) => questions.filter((question) => question.type === type).length;
  console.log(`勞動部問答 ${entries.length} 題 → 應答 ${count('official')} 題（+ 口語版 ${count('colloquial')} 題）、刻意查不到 ${count('unanswerable')} 題`);
  console.log(`不列入：常見問答專區 ${excluded.filter((e) => e.reason === 'omnibus').length} 頁、沒有引用條號 ${excluded.filter((e) => e.reason === 'uncited').length} 題`);
  console.log(`自擬題 ${self.length} 題保留。已寫入 ${QUESTIONS_FILE}（請再跑 pnpm format）`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

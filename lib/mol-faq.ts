/**
 * 勞動部常見問答的解析（純函式）：列表頁、單題頁、HTML 轉文字，以及放進資料庫與只當評測題目的拆分（PLAN.md §8 第 9 步）。
 * 評測題目的產生在 eval/tools/mol-faq.ts；抓取在 scripts/mol-faq-source.ts。
 */

export const MOL_ORIGIN = 'https://www.mol.gov.tw';

export interface MolFaqCategory {
  id: string;
  name: string;
  /** 列表網址 */
  path: string;
}

/** 要抓的勞動部常見問答分類（PLAN.md §6.2；第 6 步加入勞動保險、勞動福祉與退休） */
export const MOL_FAQ_CATEGORIES: readonly MolFaqCategory[] = [
  { id: '2284', name: '勞動條件、就業平等', path: '/1607/28690/2282/2284/' },
  { id: '2340', name: '勞動保險', path: '/1607/28690/2282/2340/' },
  { id: '2302', name: '勞動福祉、退休', path: '/1607/28690/2282/2302/' },
];

/** 次分類代碼 → 名稱（勞動部網站的分類） */
export const MOL_SUBCATEGORIES: Readonly<Record<string, string>> = {
  '2286': '勞動基準法適用',
  '2290': '工資',
  '2292': '工時(休息、休假、請假)',
  '2294': '童工、母性保護、技術生',
  '2296': '職業災害補償',
  '2298': '工作規則',
  '2320': '性別平等工作',
  '2322': '性騷擾防治',
  '2324': '就業歧視',
  '81410': '身心障礙者職場合理調整',
  '2342': '就業保險',
  '2344': '勞工保險',
  '2346': '勞工職業災害保險',
  '2304': '勞退(舊制)適用對象及工作年資',
  '2306': '勞動基準法退休要件',
  '2308': '勞動基準法退休金給付',
  '2310': '資遣費給付',
  '2314': '勞工退休準備金監督委員會',
  '2316': '新制勞工個人退休金專戶之提繳',
  '86592': '勞工退休準備金提撥對象',
  '86595': '勞工退休準備金按月、足額提撥及動支',
};

/**
 * 勞動部本身歸在其他法規的次分類：題目一律當作刻意查不到。
 * 「就業歧視」屬就業服務法（沒有收錄）。「性別平等工作」「性騷擾防治」原本也在這裡，2026-11-30 加入性別平等工作法後漏改，
 * 2026-12-01 移除：這兩類答案有引用條號的出應答題，沒引用條號的和其他類一樣不列入（不自行補條號）。
 */
export const OTHER_LAW_CATEGORIES: ReadonlySet<string> = new Set(['就業歧視']);

/** 整頁的「常見問答專區」，不是單一問題（一題引用二十幾條），不列入評測 */
export const OMNIBUS_IDS: ReadonlySet<string> = new Set(['7086', '7087', '7238', '7288', '81413']);

export interface MolFaqLink {
  id: string;
  subcategoryId: string;
  path: string;
  title: string;
}

export interface MolFaqPage {
  question: string;
  answer: string;
  updated: string | null;
  published: string | null;
}

const decodeEntities = (text: string) =>
  text
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

/**
 * HTML → 純文字。勞動部頁面有些字是 CJK 相容字元（例如 U+F92F「勞」），外觀相同但編碼不同，
 * 只轉換這一段，避免 NFKC 把全形標點也改成半形。
 */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
    .replace(/[豈-﫿]/g, (char) => char.normalize('NFKC'));
}

/** 從某個分類的列表頁取出單題連結。 */
export function parseFaqLinks(html: string, categoryPath: string): MolFaqLink[] {
  const links: MolFaqLink[] = [];
  const pattern = new RegExp(`href="(${categoryPath}(\\d+)/(\\d+)/post)" title="([^"]*)"`, 'g');
  for (const [, path, subcategoryId, id, title] of html.matchAll(pattern)) {
    links.push({ id, subcategoryId, path, title: decodeEntities(title) });
  }
  return links;
}

/** 列表頁上「共 N 筆資料」的 N；找不到時回傳 null。 */
export function parseFaqListTotal(html: string): number | null {
  const total = /共\s*<span>(\d+)<\/span>\s*筆資料/.exec(html)?.[1];
  return total === undefined ? null : Number(total);
}

/** 解析單題頁面的問題、答案與日期。 */
export function parseFaqPage(html: string): MolFaqPage {
  const question = /<th[^>]*>問題<\/th>\s*<td>([\s\S]*?)<\/td>/.exec(html)?.[1];
  const answer = /<th[^>]*>答案<\/th>\s*<td>([\s\S]*?)<\/td>\s*<\/tr>/.exec(html)?.[1];
  if (question === undefined) throw new Error('頁面格式不符：找不到「問題」欄位');
  return {
    question: htmlToText(question).replace(/\s+/g, ''),
    answer: answer === undefined ? '' : htmlToText(answer),
    updated: /<li>更新日期:([0-9-]+)<\/li>/.exec(html)?.[1] ?? null,
    published: /<li>發布日期:([0-9-]+)<\/li>/.exec(html)?.[1] ?? null,
  };
}

/**
 * 原本不放進資料庫、只當評測題目（held-out）的比例（PLAN.md §8 第 9 步，2026-11-30 使用者決定）。
 * 2026-12-31 使用者決定全部問答都放進資料庫，這個拆分只剩「評測題目分組」的用途：
 * 這組題目的評測結果在那之前代表「沒看過的問題」，之後代表「問到勞動部問答」（PLAN.md §6.1）。
 */
export const HELD_OUT_PERCENT = 30;

/**
 * 依問答編號固定拆分：編號的 FNV-1a 雜湊除以 100 的餘數小於 HELD_OUT_PERCENT 的是 held-out 那組評測題目。
 * 同一個編號永遠落在同一邊，新增問答也不會讓舊問答換邊。
 */
export function isHeldOut(id: string): boolean {
  let hash = 0x811c9dc5;
  for (const char of id) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash % 100 < HELD_OUT_PERCENT;
}

/** 單題頁面加上列表上的資訊。 */
export interface MolFaqEntry extends MolFaqLink, MolFaqPage {}

/** 放進資料庫的一題（對應 mol_faqs 表）。 */
export interface MolFaqRecord {
  id: string;
  category: string;
  subcategory: string | null;
  question: string;
  answer: string;
  searchText: string;
  sourceUrl: string;
  molUpdatedAt: string | null;
}

/** embedding 只取答案前面這麼多字（答案中位數約 200 字，少數整頁長文超過一萬字）。 */
export const FAQ_EMBED_ANSWER_CHARS = 600;

/** embedding 的輸入：分類 + 問題 + 答案開頭。 */
export function buildFaqSearchText(subcategory: string | null, question: string, answer: string): string {
  return [`勞動部常見問答${subcategory ? `｜${subcategory}` : ''}`, `問題：${question}`, `答案：${answer.slice(0, FAQ_EMBED_ANSWER_CHARS)}`].join('\n');
}

export type FaqExcludeReason = 'omnibus' | 'empty';

/** 要放進資料庫的問答：排除常見問答專區（整頁多題）、沒有答案的頁面。held-out 那組也放進去（2026-12-31 使用者決定）。 */
export function buildFaqRecords(entries: readonly MolFaqEntry[]): { records: MolFaqRecord[]; excluded: { id: string; reason: FaqExcludeReason }[] } {
  const records: MolFaqRecord[] = [];
  const excluded: { id: string; reason: FaqExcludeReason }[] = [];
  for (const entry of entries) {
    if (OMNIBUS_IDS.has(entry.id)) excluded.push({ id: entry.id, reason: 'omnibus' });
    else if (entry.answer.trim() === '') excluded.push({ id: entry.id, reason: 'empty' });
    else {
      const subcategory = MOL_SUBCATEGORIES[entry.subcategoryId] ?? null;
      records.push({
        id: entry.id,
        category: MOL_FAQ_CATEGORIES.find((category) => entry.path.startsWith(category.path))?.name ?? '',
        subcategory,
        question: entry.question,
        answer: entry.answer,
        searchText: buildFaqSearchText(subcategory, entry.question, entry.answer),
        sourceUrl: `${MOL_ORIGIN}${entry.path}`,
        molUpdatedAt: entry.updated,
      });
    }
  }
  return { records, excluded };
}

/** 資料庫裡現有的一題（同步比對用）。 */
export interface ExistingFaq {
  id: string;
  content_hash: string;
  embedding_model: string | null;
}

export interface FaqSyncPlan<T extends { id: string; contentHash: string }> {
  toEmbed: T[];
  toUpdate: T[];
  toDelete: string[];
}

/** 比對：search_text 或 embedding 模型變了才重算向量；其餘欄位一律更新（便宜）；資料庫多出來的刪除。 */
export function planFaqSync<T extends { id: string; contentHash: string }>(records: readonly T[], existing: readonly ExistingFaq[], embeddingModel: string): FaqSyncPlan<T> {
  const byId = new Map(existing.map((row) => [row.id, row]));
  const ids = new Set(records.map((record) => record.id));
  const toEmbed: T[] = [];
  const toUpdate: T[] = [];
  for (const record of records) {
    const row = byId.get(record.id);
    if (!row || row.content_hash !== record.contentHash || row.embedding_model !== embeddingModel) toEmbed.push(record);
    else toUpdate.push(record);
  }
  return { toEmbed, toUpdate, toDelete: existing.filter((row) => !ids.has(row.id)).map((row) => row.id) };
}

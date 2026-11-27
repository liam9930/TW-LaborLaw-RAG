/**
 * 勞動部常見問答 → 評測題目（PLAN.md §6.2）的純邏輯：解析列表與單題頁面、抽出答案引用的條號、分類題目。
 * 抓取與寫檔在 build-mol-questions.ts。
 */
import { buildArticleNo, NUMBER_PATTERN } from '@/lib/article-ref';

export const MOL_ORIGIN = 'https://www.mol.gov.tw';
/** 「勞動條件、就業平等」分類的列表網址 */
export const MOL_FAQ_LIST_PATH = '/1607/28690/2282/2284/';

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
};

/** 勞動部本身歸在其他法規的次分類：題目一律當作刻意查不到 */
export const OTHER_LAW_CATEGORIES: ReadonlySet<string> = new Set(['性別平等工作', '性騷擾防治', '就業歧視']);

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

/** 從列表頁取出單題連結。 */
export function parseFaqLinks(html: string): MolFaqLink[] {
  const links: MolFaqLink[] = [];
  const pattern = new RegExp(`href="(${MOL_FAQ_LIST_PATH}(\\d+)/(\\d+)/post)" title="([^"]*)"`, 'g');
  for (const [, path, subcategoryId, id, title] of html.matchAll(pattern)) {
    links.push({ id, subcategoryId, path, title: decodeEntities(title) });
  }
  return links;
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

/** 收錄的法規；其他法規只用來切斷「同法」的指涉 */
const OUR_LAWS: Readonly<Record<string, string>> = { 勞動基準法: '勞動基準法', 勞基法: '勞動基準法', 勞工請假規則: '勞工請假規則', 請假規則: '勞工請假規則', 最低工資法: '最低工資法' };
const OTHER_LAWS = [
  '勞動基準法施行細則',
  '勞基法施行細則',
  '施行細則',
  '性別平等工作法',
  '性別工作平等法',
  '就業服務法',
  '職業安全衛生法',
  '勞工職業災害保險及保護法',
  '災保法',
  '勞工退休金條例',
  '勞工保險條例',
  '就業保險法',
  '性騷擾防治法',
  '民法',
  '團體協約法',
  '勞資爭議處理法',
  '大量解僱勞工保護法',
  '身心障礙者權益保障法',
  '教師法',
  '工廠法',
  '優生保健法',
  '紀念日及節日實施條例',
  '勞資會議實施辦法',
  '公寓大廈管理條例',
  '聘用人員聘用條例',
];
/** 指涉前一個法規的說法 */
const SAME_LAW = ['同法', '本法', '該法', '同條例', '同規則', '前揭規則', '本規則'];

const LAW_PATTERN = new RegExp(`(${[...OTHER_LAWS, ...Object.keys(OUR_LAWS), ...SAME_LAW].sort((a, b) => b.length - a.length).join('|')})`, 'g');
const ARTICLE_PATTERN = new RegExp(`第\\s*(${NUMBER_PATTERN})\\s*條(?:\\s*之\\s*(${NUMBER_PATTERN}))?`, 'g');

/** 法規名稱 → 收錄法規的全名；其他法規為 null */
const lawOf = (name: string): string | null => OUR_LAWS[name] ?? null;

/**
 * 抽出答案引用的收錄法規條號，例如「勞動基準法:24」。
 * 每個條號歸給前面最近一次提到的法規；「同法」「本法」沿用前一個；問題裡提到的法規也當作上下文。
 * 其他法規的條號（例如施行細則第 5 條）不收。
 */
export function extractCitedArticles(question: string, answer: string): string[] {
  type Event = { at: number; law: string | null | undefined; articleNo?: string };
  const lawMention = (name: string) => (SAME_LAW.includes(name) ? undefined : lawOf(name));

  const questionLaws = [...question.matchAll(LAW_PATTERN)].map(([name]) => lawMention(name)).filter((law) => law !== undefined);
  const events: Event[] = [{ at: -1, law: questionLaws.at(-1) ?? null }];
  for (const match of answer.matchAll(LAW_PATTERN)) events.push({ at: match.index, law: lawMention(match[1]) });
  for (const match of answer.matchAll(ARTICLE_PATTERN)) {
    const articleNo = buildArticleNo(match[1], match[2]);
    if (articleNo !== null) events.push({ at: match.index, law: undefined, articleNo });
  }
  events.sort((a, b) => a.at - b.at);

  let current: string | null = null;
  const cited: string[] = [];
  for (const event of events) {
    if (event.articleNo === undefined) {
      if (event.law !== undefined) current = event.law; // 「同法」（undefined）不改變目前的法規
    } else if (current !== null) {
      const key = `${current}:${event.articleNo}`;
      if (!cited.includes(key)) cited.push(key);
    }
  }
  return cited;
}

/** 答案有沒有引用任何條號（不論哪部法規） */
export const citesAnyArticle = (answer: string) => new RegExp(ARTICLE_PATTERN.source).test(answer);

export interface MolEntry extends MolFaqLink, MolFaqPage {}

export interface MolQuestion {
  q: string;
  expected: string[];
  type: 'official' | 'colloquial' | 'unanswerable';
  source: 'mol';
  molId: string;
  molCategory: string;
  sourceUrl: string;
  molUpdated: string | null;
}

export interface MolBuildResult {
  questions: MolQuestion[];
  /** 不列入評測的題目與原因 */
  excluded: { id: string; reason: 'omnibus' | 'uncited' }[];
}

/**
 * 依 PLAN.md §6.2 的規則把勞動部問答分類成評測題目：
 * - 答案引用收錄的條文 → 應答題（原問法 + 口語版，條號用勞動部的答案）
 * - 只引用其他法規，或屬於其他法規的次分類 → 刻意查不到
 * - 常見問答專區、勞動條件類但沒引用任何條號 → 不列入
 */
export function buildMolQuestions(entries: readonly MolEntry[], colloquial: Readonly<Record<string, string>>, validKeys: ReadonlySet<string>): MolBuildResult {
  const questions: MolQuestion[] = [];
  const excluded: MolBuildResult['excluded'] = [];
  for (const entry of entries) {
    const category = MOL_SUBCATEGORIES[entry.subcategoryId] ?? entry.subcategoryId;
    const meta = { source: 'mol' as const, molId: entry.id, molCategory: category, sourceUrl: `${MOL_ORIGIN}${entry.path}`, molUpdated: entry.updated };
    if (OMNIBUS_IDS.has(entry.id)) {
      excluded.push({ id: entry.id, reason: 'omnibus' });
      continue;
    }
    const expected = extractCitedArticles(entry.question, entry.answer);
    const unknown = expected.filter((key) => !validKeys.has(key));
    if (unknown.length > 0) throw new Error(`勞動部問答 ${entry.id} 引用了不存在的條文：${unknown.join(', ')}`);

    if (expected.length > 0) {
      const casual = colloquial[entry.id];
      if (!casual) throw new Error(`勞動部問答 ${entry.id} 缺少口語版（eval/mol-colloquial.json）`);
      questions.push({ q: entry.question, expected, type: 'official', ...meta }, { q: casual, expected, type: 'colloquial', ...meta });
    } else if (citesAnyArticle(entry.answer) || OTHER_LAW_CATEGORIES.has(category)) {
      questions.push({ q: entry.question, expected: [], type: 'unanswerable', ...meta });
    } else {
      excluded.push({ id: entry.id, reason: 'uncited' });
    }
  }
  const unused = Object.keys(colloquial).filter((id) => !questions.some((question) => question.molId === id));
  if (unused.length > 0) throw new Error(`口語版對不到應答題：${unused.join(', ')}`);
  return { questions, excluded };
}

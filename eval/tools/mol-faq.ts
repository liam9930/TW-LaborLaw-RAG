/**
 * 勞動部常見問答 → 評測題目（PLAN.md §6.2）：抽出答案引用的條號、分類題目。
 * 頁面解析在 lib/mol-faq.ts（同步腳本也用），抓取與寫檔在 build-mol-questions.ts。
 */
import { buildArticleNo, NUMBER_PATTERN } from '@/lib/article-ref';
import { LAWS } from '@/lib/laws';
import { MOL_ORIGIN, MOL_SUBCATEGORIES, OMNIBUS_IDS, OTHER_LAW_CATEGORIES, type MolFaqLink, type MolFaqPage } from '@/lib/mol-faq';

export * from '@/lib/mol-faq';

/** 收錄的法規（讀 lib/laws.ts）：全名與別名 → 全名。勞動部答案另外會寫「請假規則」 */
const OUR_LAWS: Readonly<Record<string, string>> = Object.fromEntries([
  ...LAWS.flatMap((law) => [law.name, ...law.aliases].map((name) => [name, law.name] as const)),
  ['請假規則', '勞工請假規則'] as const,
]);
/** 沒有收錄的法規：只用來切斷「同法」的指涉，它們的條號不收 */
const OTHER_LAWS = [
  '就業服務法',
  '職業安全衛生法',
  '性騷擾防治法',
  '民法',
  '公司法',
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
  '勞工退休準備金提撥及管理辦法',
  '事業單位勞工退休準備金監督委員會組織準則',
  '職業災害勞工保護法',
  '外國專業人才延攬及僱用法',
  '強制執行法',
  '所得稅法',
  '育嬰留職停薪實施辦法',
  '勞工職業災害保險職業傷病審查準則',
  '積欠工資墊償基金提繳及墊償管理辦法',
  // 指涉前面提到的辦法、準則（都沒有收錄）
  '同辦法',
  '同準則',
  '上開辦法',
].filter((name) => !(name in OUR_LAWS));
/** 指涉前一個法規的說法 */
const SAME_LAW = ['同法', '本法', '該法', '同條例', '同規則', '前揭規則', '本規則'];
/** 單獨出現的「施行細則」：指前面提到的那部法規的施行細則（例如「勞基法第 38 條及同法施行細則第 24 條之 1」） */
const BYLAWS = '施行細則';

const LAW_PATTERN = new RegExp(`(${[...OTHER_LAWS, ...Object.keys(OUR_LAWS), ...SAME_LAW, BYLAWS].sort((a, b) => b.length - a.length).join('|')})`, 'g');
const ARTICLE_PATTERN = new RegExp(`第\\s*(${NUMBER_PATTERN})\\s*條(?:\\s*之\\s*(${NUMBER_PATTERN}))?`, 'g');

type LawMention = { kind: 'same' } | { kind: 'bylaws' } | { kind: 'law'; law: string | null };

const mentionOf = (name: string): LawMention => {
  if (SAME_LAW.includes(name)) return { kind: 'same' };
  if (name === BYLAWS) return { kind: 'bylaws' };
  return { kind: 'law', law: OUR_LAWS[name] ?? null };
};

/** 收錄法規的施行細則全名；沒有收錄時為 null（例如勞工保險條例施行細則） */
const bylawsOf = (law: string | null): string | null => {
  if (law === null) return null;
  const name = `${law}${BYLAWS}`;
  return LAWS.some((item) => item.name === name) ? name : null;
};

/**
 * 抽出答案引用的收錄法規條號，例如「勞動基準法:24」。
 * 每個條號歸給前面最近一次提到的法規；「同法」「本法」沿用前一個；單獨的「施行細則」指前一個法規的施行細則；
 * 問題裡提到的法規也當作上下文。沒有收錄的法規的條號不收。
 */
export function extractCitedArticles(question: string, answer: string): string[] {
  type Event = { at: number; mention?: LawMention; articleNo?: string };
  const apply = (current: string | null, mention: LawMention): string | null => {
    if (mention.kind === 'same') return current;
    if (mention.kind === 'bylaws') return bylawsOf(current);
    return mention.law;
  };

  let current: string | null = null;
  for (const [name] of question.matchAll(LAW_PATTERN)) current = apply(current, mentionOf(name));

  const events: Event[] = [];
  for (const match of answer.matchAll(LAW_PATTERN)) events.push({ at: match.index, mention: mentionOf(match[1]) });
  for (const match of answer.matchAll(ARTICLE_PATTERN)) {
    const articleNo = buildArticleNo(match[1], match[2]);
    if (articleNo !== null) events.push({ at: match.index, articleNo });
  }
  events.sort((a, b) => a.at - b.at);

  const cited: string[] = [];
  for (const event of events) {
    if (event.mention) {
      current = apply(current, event.mention);
    } else if (event.articleNo !== undefined && current !== null) {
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
  const missingColloquial: string[] = [];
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
      if (!casual) {
        missingColloquial.push(entry.id);
        continue;
      }
      questions.push({ q: entry.question, expected, type: 'official', ...meta }, { q: casual, expected, type: 'colloquial', ...meta });
    } else if (citesAnyArticle(entry.answer) || OTHER_LAW_CATEGORIES.has(category)) {
      questions.push({ q: entry.question, expected: [], type: 'unanswerable', ...meta });
    } else {
      excluded.push({ id: entry.id, reason: 'uncited' });
    }
  }
  if (missingColloquial.length > 0) throw new Error(`${missingColloquial.length} 題應答題缺少口語版（eval/mol-colloquial.json）：${missingColloquial.join(', ')}`);
  const unused = Object.keys(colloquial).filter((id) => !questions.some((question) => question.molId === id));
  if (unused.length > 0) throw new Error(`口語版對不到應答題：${unused.join(', ')}`);
  return { questions, excluded };
}

import { articleKey, buildArticleNo, NUMBER_PATTERN } from '@/lib/article-ref';

/**
 * 罰則對照（PLAN.md §8 第 8 步）：從罰則條文本文解析出「違反哪些條文會依這條處罰」，
 * 回答引用到這些條文時，把罰則條文也送進 prompt。純函式，對照表由 scripts/build-penalties.ts 產生到 data/penalties.json。
 */

export interface PenaltySourceArticle {
  lawName: string;
  articleNo: string;
  chapter: string | null;
  content: string;
}

/** 條號 → 適用的罰則條號（都是 articleKey 格式，例如「勞動基準法:24」→ ["勞動基準法:79"]）。 */
export type PenaltyIndex = Readonly<Record<string, readonly string[]>>;

/**
 * 罰則條文沒有逐條列出、要人工補上的對照：整部法規的條文都適用。
 * - 勞工請假規則是勞基法第 43 條授權訂定的標準，勞基法第 79 條第 1 項第 3 款處罰「違反中央主管機關依第四十三條所定假期或事假以外期間內工資給付之最低標準」。
 * - 最低工資法第 17 條處罰「議定之工資低於最低工資」，條文沒有寫條號。
 */
export const LAW_WIDE_PENALTIES: Readonly<Record<string, readonly string[]>> = {
  勞工請假規則: ['勞動基準法:79'],
  最低工資法: ['最低工資法:17'],
};

/** 章節是「罰則」，或沒有章節、本文寫「處……罰鍰」的條文（例如最低工資法第 17 條）。 */
export function isPenaltyArticle(article: PenaltySourceArticle): boolean {
  if (article.chapter !== null) return article.chapter.includes('罰則');
  return /處[^。]*(罰鍰|罰金|徒刑|拘役)/.test(article.content);
}

const REF_PATTERN = new RegExp(`第(${NUMBER_PATTERN})條(?:之(${NUMBER_PATTERN}))?`, 'g');
/** 條號前面是別的法規名稱（例如「勞動基準法第」「依就業服務法第」）時不算本法條文；「本法」「本條例」算本法。 */
const OTHER_LAW_BEFORE = /(?<!本)(法|條例|規則|細則|辦法)$/;

interface ParsedRef {
  articleNo: string;
  start: number;
  end: number;
}

/** 罰則條文本文裡提到的本法條號；「第七條至第十條」展開成範圍內所有存在的條文（含「之 N」）。 */
export function referencedArticles(content: string, existing: readonly string[]): string[] {
  const refs: ParsedRef[] = [];
  for (const match of content.matchAll(REF_PATTERN)) {
    const start = match.index;
    if (OTHER_LAW_BEFORE.test(content.slice(Math.max(0, start - 8), start))) continue;
    const articleNo = buildArticleNo(match[1], match[2]);
    if (articleNo !== null) refs.push({ articleNo, start, end: start + match[0].length });
  }

  const mainOf = (articleNo: string) => Number.parseInt(articleNo, 10);
  const result = new Set<string>();
  refs.forEach((ref, index) => {
    const next = refs[index + 1];
    if (next && content.slice(ref.end, next.start) === '至') {
      // 範圍：起點到終點之間的條文都算；終點只算本條，不含終點的「之 N」
      const from = mainOf(ref.articleNo);
      const to = mainOf(next.articleNo);
      for (const articleNo of existing) {
        const main = mainOf(articleNo);
        if ((main >= from && main < to) || articleNo === next.articleNo || articleNo === ref.articleNo) result.add(articleNo);
      }
    } else if (existing.includes(ref.articleNo)) {
      result.add(ref.articleNo);
    }
  });
  return [...result];
}

/** 由全部條文建立罰則對照。罰則條文互相引用（例如「有前條規定行為」）不算。 */
export function buildPenaltyIndex(articles: readonly PenaltySourceArticle[]): Record<string, string[]> {
  const index: Record<string, string[]> = {};
  const add = (target: string, penalty: string) => {
    const list = (index[target] ??= []);
    if (!list.includes(penalty)) list.push(penalty);
  };

  const lawNames = [...new Set(articles.map((article) => article.lawName))];
  for (const lawName of lawNames) {
    const lawArticles = articles.filter((article) => article.lawName === lawName);
    const penaltyNos = new Set(lawArticles.filter(isPenaltyArticle).map((article) => article.articleNo));
    const targets = lawArticles.map((article) => article.articleNo).filter((articleNo) => !penaltyNos.has(articleNo));
    for (const penalty of lawArticles.filter((article) => penaltyNos.has(article.articleNo))) {
      for (const target of referencedArticles(penalty.content, targets)) add(articleKey(lawName, target), articleKey(lawName, penalty.articleNo));
    }
    for (const penaltyKey of LAW_WIDE_PENALTIES[lawName] ?? []) {
      for (const target of targets) {
        if (articleKey(lawName, target) !== penaltyKey) add(articleKey(lawName, target), penaltyKey);
      }
    }
  }
  return index;
}

/** 長問題或問題提到合不合法、罰則時，才補罰則條文（罰則條文很長，避免每題都多花 token）。 */
export function wantsPenalties(question: string, isLong: boolean): boolean {
  return isLong || /罰|違法|合法|違反|檢舉|申訴/.test(question);
}

/** 一題最多補幾條罰則條文、只看檢索結果的前幾條。 */
export const MAX_PENALTY_ARTICLES = 2;
export const PENALTY_SOURCE_COUNT = 5;

/** 依檢索結果的排名，挑出要補上的罰則條號（不重複、不含已經在檢索結果裡的）。 */
export function selectPenalties(retrievedKeys: readonly string[], index: PenaltyIndex, max: number = MAX_PENALTY_ARTICLES, sourceCount: number = PENALTY_SOURCE_COUNT): string[] {
  const selected: string[] = [];
  for (const key of retrievedKeys.slice(0, sourceCount)) {
    for (const penalty of index[key] ?? []) {
      if (selected.length >= max) return selected;
      if (!selected.includes(penalty) && !retrievedKeys.includes(penalty)) selected.push(penalty);
    }
  }
  return selected;
}

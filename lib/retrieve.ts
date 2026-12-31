import { articleKey } from '@/lib/article-ref';
import type { RetrievedArticle, RetrievedFaq, RetrievedInterp } from '@/lib/chat-types';
import { embedQuery, toPgVector } from '@/lib/embed';
import { selectFaqsForParts, type FaqRow, type FaqSettings } from '@/lib/faq';
import { selectInterps, type InterpRow, type InterpSettings } from '@/lib/interp';
import { combineResults, type KeywordResult, type RetrievalSettings, type RetrievalSources } from '@/lib/hybrid';
import type { LawSource } from '@/lib/laws';
import { extractArticleRefs, type ArticleRef } from '@/lib/query-refs';
import { splitQuestions } from '@/lib/question-split';
import type { StageTimer } from '@/lib/stage-timer';
import { createAdminClient } from '@/lib/supabase';

/**
 * 連資料庫的檢索函式（server 端專用）。合併邏輯在 lib/hybrid.ts（純函式）。
 * 三路：條號精確比對、trigram 關鍵字、向量（PLAN.md §5.2）。
 */

interface ArticleRow {
  law_name: string;
  law_code: string;
  article_no: string;
  chapter: string | null;
  content: string;
  source_url: string;
}

const toArticle = (row: ArticleRow, similarity: number | null): RetrievedArticle => ({
  lawName: row.law_name,
  lawCode: row.law_code,
  articleNo: row.article_no,
  chapter: row.chapter ?? null,
  content: row.content,
  sourceUrl: row.source_url,
  similarity,
});

/** 向量檢索：呼叫 match_articles_vector。已經算好問題向量時傳入，避免重算。 */
export async function searchByVector(question: string, matchCount: number, embedding?: readonly number[]): Promise<RetrievedArticle[]> {
  const vector = embedding ?? (await embedQuery(question));
  const { data, error } = await createAdminClient().rpc('match_articles_vector', { query_embedding: toPgVector(vector), match_count: matchCount });
  if (error) throw new Error(`向量檢索失敗：${error.message}`);
  return data.map((row) => toArticle(row, row.similarity));
}

/** 關鍵字檢索：呼叫 match_articles_keyword（pg_trgm word_similarity）。 */
export async function searchByKeyword(question: string, matchCount: number): Promise<KeywordResult[]> {
  const { data, error } = await createAdminClient().rpc('match_articles_keyword', { query_text: question, match_count: matchCount });
  if (error) throw new Error(`關鍵字檢索失敗：${error.message}`);
  return data.map((row) => ({ ...toArticle(row, null), keywordScore: row.score }));
}

/** 條號直查：沒指定法規時，到每一部收錄的法規找同一個條號。 */
export async function findArticle(law: LawSource | null, articleNo: string): Promise<RetrievedArticle[]> {
  let query = createAdminClient().from('law_articles').select('law_name, law_code, article_no, chapter, content, source_url').eq('article_no', articleNo);
  if (law) query = query.eq('law_code', law.code);
  const { data, error } = await query.order('law_code').order('part_no');
  if (error) throw new Error(`查詢條文失敗：${error.message}`);
  // 依款切分的條文有多列，每一列的 content 都是整條，每部法規只留一列
  const firstPerLaw = data.filter((row, index) => data.findIndex((other) => other.law_code === row.law_code) === index);
  return firstPerLaw.map((row) => toArticle(row, null));
}

/**
 * 條號精確比對。問題沒寫法規、而且不只一部法規有這一條時（例如「第 9 條是什麼意思」）不算精確比對，
 * 交給向量檢索判斷是哪一部，避免把每部法規的同號條文都排在最前面。
 */
async function findArticles(refs: readonly ArticleRef[]): Promise<RetrievedArticle[]> {
  const results = await Promise.all(
    refs.map(async (ref) => {
      const found = await findArticle(ref.law, ref.articleNo);
      return ref.law === null && found.length > 1 ? [] : found;
    }),
  );
  return results.flat();
}

/** 三路檢索的原始結果（評測時用同一份結果比較不同設定）。 */
export async function fetchSources(question: string, settings: Pick<RetrievalSettings, 'candidateCount' | 'useExact' | 'useKeyword'>, embedding?: readonly number[]): Promise<RetrievalSources> {
  const [exact, vector, keyword] = await Promise.all([
    settings.useExact ? findArticles(extractArticleRefs(question)) : Promise.resolve([]),
    searchByVector(question, settings.candidateCount, embedding),
    settings.useKeyword ? searchByKeyword(question, settings.candidateCount) : Promise.resolve([]),
  ]);
  return { exact, vector, keyword };
}

/** 檢索並合併；回傳空陣列表示查不到。 */
export async function retrieve(question: string, settings: RetrievalSettings): Promise<RetrievedArticle[]> {
  return combineResults(await fetchSources(question, settings), settings);
}

/**
 * 勞動部問答的向量檢索（PLAN.md §8 第 9 步）：呼叫 match_faqs_vector，依相似度排序（還沒套門檻）。
 * 也給「直接顯示問答原文」判斷用（lib/rag.ts，PLAN.md §8 第 16 步）。
 */
export async function searchFaqRows(embedding: readonly number[], matchCount: number): Promise<FaqRow[]> {
  const { data, error } = await createAdminClient().rpc('match_faqs_vector', { query_embedding: toPgVector(embedding), match_count: matchCount });
  if (error) throw new Error(`問答檢索失敗：${error.message}`);
  return data.map((row) => ({
    id: row.id,
    subcategory: row.subcategory,
    question: row.question,
    answer: row.answer,
    sourceUrl: row.source_url,
    updated: row.mol_updated_at,
    similarity: row.similarity,
  }));
}

/**
 * 勞動部問答檢索：一次問好幾個問題時（例如「颱風停班會扣薪嗎？工讀生有資遣費嗎？」），每一小題各自檢索再輪流取，
 * 避免整句的向量偏向其中一題；只有一題時用整句的向量（與條文共用）。
 */
export async function searchFaqs(question: string, embedding: readonly number[], settings: FaqSettings): Promise<RetrievedFaq[]> {
  if (settings.count === 0) return [];
  const parts = splitQuestions(question);
  if (parts.length === 0) return selectFaqsForParts([await searchFaqRows(embedding, settings.count)], settings);
  const lists = await Promise.all(parts.map(async (part) => searchFaqRows(await embedQuery(part), settings.maxMultiCount)));
  return selectFaqsForParts(lists, settings);
}

interface InterpRpcRow {
  id: string;
  doc_no: string;
  issuer: string;
  issued_on: string | null;
  subject: string;
  body: string;
  related_keys: string[];
  source_url: string;
  similarity: number;
}

const toInterpRow = (row: InterpRpcRow): InterpRow => ({
  id: row.id,
  docNo: row.doc_no,
  issuer: row.issuer,
  issuedOn: row.issued_on,
  subject: row.subject,
  body: row.body,
  relatedKeys: row.related_keys,
  sourceUrl: row.source_url,
  similarity: row.similarity,
});

/** 勞動部函釋的整體向量檢索（PLAN.md §8 第 10 步）。 */
async function searchInterpsGlobal(embedding: readonly number[], matchCount: number): Promise<InterpRow[]> {
  const { data, error } = await createAdminClient().rpc('match_interps_vector', { query_embedding: toPgVector(embedding), match_count: matchCount });
  if (error) throw new Error(`函釋檢索失敗：${error.message}`);
  return data.map(toInterpRow);
}

/** 檢索到的條文帶出函釋：相關法條包含這些條文的函釋，依和問題的相似度排序。 */
async function searchInterpsForArticles(embedding: readonly number[], keys: readonly string[], matchCount: number): Promise<InterpRow[]> {
  if (keys.length === 0) return [];
  const { data, error } = await createAdminClient().rpc('match_interps_for_articles', { query_embedding: toPgVector(embedding), article_keys: [...keys], match_count: matchCount });
  if (error) throw new Error(`函釋檢索失敗：${error.message}`);
  return data.map(toInterpRow);
}

export interface RetrievalResult {
  articles: RetrievedArticle[];
  faqs: RetrievedFaq[];
  interps: RetrievedInterp[];
  /** 這次檢索用的問題向量（回答快取比對用） */
  embedding: number[];
}

/**
 * 條文、勞動部問答、勞動部函釋一起檢索，整句的問題向量只算一次。
 * 函釋有兩種來源（PLAN.md §8 第 10 步）：排名前幾的條文帶出的函釋優先，不足再補整體向量檢索的結果。
 */
export async function retrieveWithSupplements(question: string, settings: RetrievalSettings, faqSettings: FaqSettings, interpSettings: InterpSettings, timer?: StageTimer): Promise<RetrievalResult> {
  const embedding = await embedQuery(question);
  timer?.mark('embed');
  const useInterps = interpSettings.count > 0;
  const [sources, faqs, globalInterps] = await Promise.all([
    fetchSources(question, settings, embedding),
    searchFaqs(question, embedding, faqSettings),
    useInterps ? searchInterpsGlobal(embedding, interpSettings.count) : Promise.resolve([]),
  ]);
  timer?.mark('search');
  const articles = combineResults(sources, settings);
  const sourceKeys = articles.slice(0, interpSettings.sourceArticleCount).map((article) => articleKey(article.lawName, article.articleNo));
  const linkedInterps = useInterps ? await searchInterpsForArticles(embedding, sourceKeys, interpSettings.count) : [];
  timer?.mark('linkedInterps');
  return { articles, faqs, interps: selectInterps(linkedInterps, globalInterps, interpSettings), embedding };
}

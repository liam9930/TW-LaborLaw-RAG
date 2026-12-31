import { faqCitedKeys } from '@/lib/article-enrichment';
import { articleKey, parseArticleOnlyQuery } from '@/lib/article-ref';
import { isLongQuestion } from '@/lib/chat-request';
import type { RetrievedArticle, RetrievedFaq, RetrievedInterp, WageNotice } from '@/lib/chat-types';
import { toTaipeiDate } from '@/lib/data-version';
import { FAQ_SETTINGS, type FaqSettings } from '@/lib/faq';
import { FAQ_DIRECT_SETTINGS, formatDirectFaqReply, lawsAmendedAfter, pickDirectFaq } from '@/lib/faq-direct';
import { INTERP_SETTINGS, type InterpSettings } from '@/lib/interp';
import { citationName, findLaw, LAWS } from '@/lib/laws';
import { selectWageNotices, wantsMinimumWage } from '@/lib/minimum-wage';
import { MINIMUM_WAGES } from '@/lib/minimum-wage-data';
import { selectPenalties, wantsPenalties } from '@/lib/penalties';
import { PENALTY_INDEX } from '@/lib/penalties-data';
import { buildSystemPrompt, buildUserPrompt, formatAmbiguousArticleReply, formatArticleReply, NOT_FOUND_PHRASE, NOT_FOUND_REPLY } from '@/lib/prompt';
import { findArticle, retrieveWithSupplements, searchFaqRows } from '@/lib/retrieve';
import { RETRIEVAL_SETTINGS } from '@/lib/retrieval-settings';
import type { StageTimer } from '@/lib/stage-timer';

/** 回答方式：直接回覆（條號直查、查不到）不呼叫 LLM；其餘把條文和問題交給 LLM。 */
export type AnswerPlan =
  | {
      kind: 'direct';
      /**
       * budget：全站當天的 LLM 額度用完（Route Handler 依檢索結果改成直接回覆，卡片照樣顯示）
       * faq-direct：問到勞動部常見問答，直接顯示原文（PLAN.md §8 第 16 步）
       */
      reason: 'article-lookup' | 'article-ambiguous' | 'article-missing' | 'not-found' | 'popular' | 'budget' | 'faq-direct';
      articles: RetrievedArticle[];
      reply: string;
      faqs?: RetrievedFaq[];
      interps?: RetrievedInterp[];
      wages?: WageNotice[];
    }
  | { kind: 'llm'; articles: RetrievedArticle[]; faqs: RetrievedFaq[]; interps: RetrievedInterp[]; wages: WageNotice[]; system: string; prompt: string; embedding: number[] };

export interface PlanOptions {
  /** 上一則使用者問題；這一輪單獨檢索查不到時，合併上一題再檢索一次（追問，例如「那休息日呢」） */
  previousQuestion?: string;
  /** 勞動部問答的檢索設定；評測「加入問答前」時傳 NO_FAQ */
  faqSettings?: FaqSettings;
  /** 勞動部函釋的檢索設定；評測「加入函釋前」時傳 NO_INTERP */
  interpSettings?: InterpSettings;
  /** 是否帶出勞動部最低工資公告；評測「加入公告前」時傳 false（PLAN.md §8 第 14 步） */
  minimumWage?: boolean;
  /** 台灣時間的今天 YYYY-MM-DD，決定哪一筆公告現在生效；沒給就用現在的時間 */
  today?: string;
  /** 記錄各階段耗時（Route Handler 寫進 chat_usage log） */
  timer?: StageTimer;
  /**
   * 問到勞動部常見問答時直接顯示原文（PLAN.md §8 第 16 步）：Route Handler 只在對話第一題時傳。
   * lawModified 讀各法規的最後修正日期（「法規已修正」提醒用），只在真的要直接顯示時才呼叫。
   */
  directFaq?: { lawModified: () => Promise<ReadonlyMap<string, string | null>> };
}

/** Route Handler 與回答評測共用：決定這一題要怎麼回答。 */
export async function planAnswer(question: string, options: PlanOptions = {}): Promise<AnswerPlan> {
  // 1. 只輸入條號：直接回條文，不呼叫 LLM（PLAN.md §5.4）
  const articleQuery = parseArticleOnlyQuery(question);
  if (articleQuery) {
    const articles = await findArticle(articleQuery.law, articleQuery.articleNo);
    options.timer?.mark('lookup');
    // 沒寫法規、又不只一部法規有這一條：請使用者補上法規名稱，不猜是哪一部
    if (articleQuery.law === null && articles.length > 1) {
      const example = findLaw(articles[0].lawName);
      const reply = formatAmbiguousArticleReply(
        articleQuery.articleNo,
        articles.map((article) => article.lawName),
        example ? citationName(example) : articles[0].lawName,
      );
      return { kind: 'direct', reason: 'article-ambiguous', articles: [], reply };
    }
    if (articles.length > 0) {
      return { kind: 'direct', reason: 'article-lookup', articles, reply: formatArticleReply(articles) };
    }
    const lawNames = articleQuery.law ? `《${articleQuery.law.name}》` : LAWS.map((law) => `《${law.name}》`).join('、');
    return { kind: 'direct', reason: 'article-missing', articles: [], reply: `${NOT_FOUND_PHRASE}${lawNames}第 ${articleQuery.articleNo} 條（可能不存在或已刪除）。` };
  }

  // 2. 混合檢索；全部低於門檻就直接回查不到，不呼叫 LLM（PLAN.md §5.3）
  // 勞動部問答、函釋用同一個問題向量一起找（PLAN.md §8 第 9、10 步）；條文查不到時不單靠問答或函釋回答
  const faqSettings = options.faqSettings ?? FAQ_SETTINGS;
  const interpSettings = options.interpSettings ?? INTERP_SETTINGS;
  let { articles, faqs, interps, embedding } = await retrieveWithSupplements(question, RETRIEVAL_SETTINGS, faqSettings, interpSettings, options.timer);
  if (articles.length === 0 && options.previousQuestion) {
    ({ articles, faqs, interps, embedding } = await retrieveWithSupplements(`${options.previousQuestion}\n${question}`, RETRIEVAL_SETTINGS, faqSettings, interpSettings, options.timer));
  }
  if (articles.length === 0) {
    return { kind: 'direct', reason: 'not-found', articles: [], reply: NOT_FOUND_REPLY };
  }

  // 問到勞動部常見問答（第一名過門檻、明顯贏過第二名）：直接顯示原文，不呼叫 LLM（PLAN.md §8 第 16 步）
  // 用整句向量的前兩名判斷（和門檻評測一樣）：勞動部的問題常是一題裡問兩件事（「期限為何？可否分期？」），拆成小題就對不上
  if (options.directFaq) {
    const picked = pickDirectFaq(await searchFaqRows(embedding, 2), FAQ_DIRECT_SETTINGS);
    options.timer?.mark('faqDirect');
    if (picked) return planDirectFaq({ ...picked, label: 'A' }, articles, await options.directFaq.lawModified());
  }

  // 3. 長問題或問到合不合法時，補上檢索結果對應的罰則條文（PLAN.md §8 第 8 步）
  if (wantsPenalties(question, isLongQuestion(question))) {
    const penaltyKeys = selectPenalties(
      articles.map((article) => articleKey(article.lawName, article.articleNo)),
      PENALTY_INDEX,
    );
    articles = [...articles, ...(await fetchArticlesByKey(penaltyKeys))];
    options.timer?.mark('penalties');
  }

  // 4. 問到最低工資、或檢索到最低工資相關條文時，帶出勞動部公告的金額（PLAN.md §8 第 14 步）；條文查不到時不單靠公告回答（上面已經返回）
  const today = options.today ?? toTaipeiDate(new Date().toISOString()) ?? new Date().toISOString().slice(0, 10);
  const articleKeys = articles.map((article) => articleKey(article.lawName, article.articleNo));
  const wages = options.minimumWage !== false && wantsMinimumWage(question, articleKeys) ? selectWageNotices(MINIMUM_WAGES, today) : [];

  return { kind: 'llm', articles, faqs, interps, wages, system: buildSystemPrompt(), prompt: buildUserPrompt(question, articles, faqs, interps, wages, today), embedding };
}

/**
 * 直接顯示問答原文：卡片是官方答案引用的現行條文（從資料庫取，不讓 LLM 產生）；答案沒寫條號、或條號都查不到時，改用這一輪檢索到的條文。
 * 官方答案引用的法規在問答更新後修正過時，回覆加一行提醒。
 */
async function planDirectFaq(faq: RetrievedFaq, retrieved: RetrievedArticle[], lawModified: ReadonlyMap<string, string | null>): Promise<AnswerPlan> {
  const keys = faqCitedKeys(faq.answer);
  const cited = await fetchArticlesByKey(keys);
  const amended = lawsAmendedAfter(keys, faq.updated, lawModified).map((name) => ({ name, modifiedAt: lawModified.get(name) ?? '' }));
  return { kind: 'direct', reason: 'faq-direct', articles: cited.length > 0 ? cited : retrieved, reply: formatDirectFaqReply(faq, amended), faqs: [faq] };
}

/** 依 articleKey（「勞動基準法:79」）取出條文。 */
export async function fetchArticlesByKey(keys: readonly string[]): Promise<RetrievedArticle[]> {
  const found = await Promise.all(
    keys.map(async (key) => {
      const [lawName, articleNo] = key.split(':');
      const law = findLaw(lawName);
      return law ? (await findArticle(law, articleNo)).slice(0, 1) : [];
    }),
  );
  return found.flat();
}

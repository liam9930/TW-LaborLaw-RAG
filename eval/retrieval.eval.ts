/**
 * 檢索評測（PLAN.md §6）：直接呼叫檢索函式，不經過 LLM。每題算一次問題向量。
 *
 *   pnpm eval retrieval
 *   EVAL_LABEL=split-clause pnpm eval retrieval   結果檔名加上這次改動的名稱，避免蓋掉前一次結果
 *   EVAL_CANDIDATES=20 pnpm eval retrieval        向量、關鍵字各取 20 條存進 raw，供離線模擬（各設定仍只用前 candidateCount 條）
 *
 * 每題只跑一次三路檢索（條號、關鍵字、向量），不同設定用同一份結果合併後比較，不重算向量。
 * 結果寫入 eval/results/<日期>-retrieval[-<EVAL_LABEL>].json。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { articleKey } from '@/lib/article-ref';
import { combineResults, type RetrievalSettings, type RetrievalSources } from '@/lib/hybrid';
import { fetchSources } from '@/lib/retrieve';
import { summarizeRetrieval } from '@/lib/retrieval-metrics';
import { VECTOR_ONLY } from '@/lib/retrieval-settings';

interface EvalQuestion {
  q: string;
  expected: string[];
  type: string;
  /** self：自擬題；mol：勞動部常見問答（預期條號取自勞動部答案引用的條號） */
  source: 'self' | 'mol';
}

/** 分組列出數字：勞動部原問法與口語版分開，查不到的題目歸在原問法那組。 */
const GROUPS: { name: string; filter: (question: EvalQuestion) => boolean }[] = [
  { name: '全部', filter: () => true },
  { name: '自擬', filter: (question) => question.source === 'self' },
  { name: '勞動部原問法', filter: (question) => question.source === 'mol' && question.type !== 'colloquial' },
  { name: '勞動部口語版', filter: (question) => question.source === 'mol' && question.type === 'colloquial' },
];

/** 每題之間稍等，避免超過 embedding 每分鐘的請求上限。 */
const QUESTION_DELAY_MS = 700;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** 要比較的設定。Recall@8 需要 8 條，所以評測時 limit 一律用 8（線上送進 prompt 的條數另外決定）。 */
const CONFIGS: { name: string; settings: RetrievalSettings }[] = [
  { name: '純向量', settings: VECTOR_ONLY },
  { name: '向量 + trigram（≥0.2）', settings: { ...VECTOR_ONLY, useKeyword: true, minKeywordScore: 0.2 } },
  { name: '向量 + trigram（≥0.3）', settings: { ...VECTOR_ONLY, useKeyword: true, minKeywordScore: 0.3 } },
  { name: '向量 + trigram（≥0.4）', settings: { ...VECTOR_ONLY, useKeyword: true, minKeywordScore: 0.4 } },
  { name: '純向量 + 條號精確比對', settings: { ...VECTOR_ONLY, useExact: true } },
  { name: '向量 + trigram（≥0.3）+ 條號', settings: { ...VECTOR_ONLY, useExact: true, useKeyword: true, minKeywordScore: 0.3 } },
  { name: '向量 + trigram（≥0.3）+ 條號，k=20', settings: { ...VECTOR_ONLY, useExact: true, useKeyword: true, minKeywordScore: 0.3, rrfK: 20 } },
].map((config) => ({ ...config, settings: { ...config.settings, limit: 8 } }));

/** 每題向量、關鍵字各取幾條存進 raw（預設 8）；比較設定時各設定只用前 settings.candidateCount 條，數字和取 8 條時一致。 */
const RAW_CANDIDATES = Number(process.env.EVAL_CANDIDATES ?? 8);

/** 只留前 n 條候選，模擬線上 candidateCount。 */
const takeCandidates = (sources: RetrievalSources, count: number): RetrievalSources => ({ exact: sources.exact, vector: sources.vector.slice(0, count), keyword: sources.keyword.slice(0, count) });

const keysOf = (articles: readonly { lawName: string; articleNo: string }[]) => articles.map((article) => articleKey(article.lawName, article.articleNo));
const fixed = (value: number | null, digits = 3) => (value === null ? null : Number(value.toFixed(digits)));

it('檢索：Recall@5、Recall@8、Hit@5、Hit@8、MRR', async () => {
  const questions = JSON.parse(await readFile('eval/questions.json', 'utf8')) as EvalQuestion[];

  // 1. 每題跑一次三路檢索
  const sources: RetrievalSources[] = [];
  for (const [index, question] of questions.entries()) {
    if (index > 0) await sleep(QUESTION_DELAY_MS);
    sources.push(await fetchSources(question.q, { candidateCount: Math.max(RAW_CANDIDATES, 8), useExact: true, useKeyword: true }));
  }

  // 2. 每種設定用同一份結果合併
  const results = CONFIGS.map(({ name, settings }) => {
    const perQuestion = questions.map((question, index) => ({
      q: question.q,
      type: question.type,
      source: question.source,
      expected: question.expected,
      retrieved: keysOf(combineResults(takeCandidates(sources[index], settings.candidateCount), settings)),
    }));
    const groups = Object.fromEntries(GROUPS.map((group) => [group.name, summarizeRetrieval(perQuestion.filter((_, index) => group.filter(questions[index])))]));
    return { name, settings, summary: groups['全部'], groups, perQuestion };
  });

  // 3. 輸出表格並寫入結果檔
  for (const group of GROUPS) {
    console.log(group.name);
    console.table(
      results.map(({ name, groups }) => ({
        設定: name,
        'Recall@5': fixed(groups[group.name].recallAt5),
        'Recall@8': fixed(groups[group.name].recallAt8),
        'Hit@5': fixed(groups[group.name].hitAt5),
        'Hit@8': fixed(groups[group.name].hitAt8),
        MRR: fixed(groups[group.name].mrr),
        查不到題卻回傳條文: fixed(groups[group.name].unanswerableRetrievedRate),
      })),
    );
  }

  const raw = questions.map((question, index) => ({
    q: question.q,
    expected: question.expected,
    exact: keysOf(sources[index].exact),
    vector: sources[index].vector.map((article) => ({ key: articleKey(article.lawName, article.articleNo), similarity: fixed(article.similarity) })),
    keyword: sources[index].keyword.map((article) => ({ key: articleKey(article.lawName, article.articleNo), score: fixed(article.keywordScore) })),
  }));

  const date = new Date().toISOString().slice(0, 10);
  await mkdir('eval/results', { recursive: true });
  const label = process.env.EVAL_LABEL ? `-${process.env.EVAL_LABEL.replace(/[^\w-]/g, '')}` : '';
  const file = `eval/results/${date}-retrieval${label}.json`;
  await writeFile(file, `${JSON.stringify({ date, questionCount: questions.length, configs: results, raw }, null, 2)}\n`, 'utf8');
  console.log(`結果已寫入 ${file}`);

  expect(results).toHaveLength(CONFIGS.length);
});

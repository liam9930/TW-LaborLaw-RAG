/**
 * 檢索前改寫問題的評測（PLAN.md §6.3）：每題用 LLM 改寫一次、算改寫後的向量，只評檢索、不產生回答。
 *
 *   EVAL_BASE=eval/results/2026-12-03-retrieval-candidates20.json pnpm eval rewrite
 *
 * 原問題的條號精確比對與向量前 20 條直接沿用 EVAL_BASE（EVAL_CANDIDATES=20 跑出的檢索結果），不重算。
 * 會呼叫 LLM（改寫模型見 REWRITE_MODEL）與 embedding，執行前先跟使用者確認。
 * 結果寫入 eval/results/<日期>-rewrite[-<EVAL_LABEL>].json，raw 存每題的改寫與向量前 20 條，供離線比較其他合併方式。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { generateText } from 'ai';
import { expect, it } from 'vitest';
import { articleKey } from '@/lib/article-ref';
import { chatModelSettings, type ChatModelId } from '@/lib/llm';
import { buildRewritePrompt, buildRewriteSystemPrompt, parseRewrite } from '@/lib/query-rewrite';
import { searchByVector } from '@/lib/retrieve';
import { summarizeRetrieval, type RetrievalSample } from '@/lib/retrieval-metrics';
import { VECTOR_ONLY } from '@/lib/retrieval-settings';
import { reciprocalRankFusion } from '@/lib/rrf';

/** 2026-12-03 使用者決定用 3.8 Flash 評估 */
const REWRITE_MODEL: ChatModelId = 'gemini-3.8-flash';
const CANDIDATES = 20;
const LIMIT = 8;
const CONCURRENCY = 3;

interface EvalQuestion {
  q: string;
  expected: string[];
  type: string;
  source: 'self' | 'mol';
}

interface Scored {
  key: string;
  similarity: number;
}

interface BaseRaw {
  q: string;
  exact: string[];
  vector: Scored[];
}

interface RewriteRaw {
  q: string;
  rewrite: string | null;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  vector: Scored[];
}

const GROUPS: { name: string; filter: (question: EvalQuestion) => boolean }[] = [
  { name: '全部', filter: () => true },
  { name: '自擬', filter: (question) => question.source === 'self' },
  { name: '勞動部原問法', filter: (question) => question.source === 'mol' && question.type !== 'colloquial' },
  { name: '勞動部口語版', filter: (question) => question.source === 'mol' && question.type === 'colloquial' },
];

const above = (items: readonly Scored[]) => items.filter((item) => item.similarity >= VECTOR_ONLY.minSimilarity).map((item) => item.key);
const withExact = (exact: readonly string[], keys: readonly string[]) => [...new Set([...exact, ...keys])].slice(0, LIMIT);

/** 比較的合併方式：條號精確比對一律排最前面 */
const STRATEGIES: { name: string; combine: (base: BaseRaw, rewrite: RewriteRaw) => string[] }[] = [
  { name: '原問題（現在）', combine: (base) => withExact(base.exact, above(base.vector)) },
  { name: '只用改寫', combine: (base, rewrite) => withExact(base.exact, above(rewrite.vector)) },
  {
    name: 'RRF 合併（k=60）',
    combine: (base, rewrite) =>
      withExact(
        base.exact,
        reciprocalRankFusion([above(base.vector), above(rewrite.vector)], 60).map((item) => item.key),
      ),
  },
  {
    name: '取兩者相似度較高者',
    combine: (base, rewrite) => {
      const best = new Map<string, number>();
      for (const item of [...base.vector, ...rewrite.vector]) best.set(item.key, Math.max(best.get(item.key) ?? 0, item.similarity));
      const sorted = [...best.entries()].sort((a, b) => b[1] - a[1]).map(([key, similarity]) => ({ key, similarity }));
      return withExact(base.exact, above(sorted));
    },
  },
];

async function rewriteOne(question: string): Promise<RewriteRaw> {
  const started = Date.now();
  const { text, totalUsage } = await generateText({ ...chatModelSettings(REWRITE_MODEL), system: buildRewriteSystemPrompt(), prompt: buildRewritePrompt(question) });
  const latencyMs = Date.now() - started;
  const rewrite = parseRewrite(text);
  const vector =
    rewrite === null
      ? []
      : (await searchByVector(rewrite, CANDIDATES)).map((article) => ({ key: articleKey(article.lawName, article.articleNo), similarity: Number((article.similarity ?? 0).toFixed(3)) }));
  return { q: question, rewrite, inputTokens: totalUsage.inputTokens ?? 0, outputTokens: totalUsage.outputTokens ?? 0, latencyMs, vector };
}

async function withRetry<T>(task: () => Promise<T>): Promise<T> {
  try {
    return await task();
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    return task();
  }
}

it('檢索前改寫問題：原問題、只用改寫、合併', async () => {
  const basePath = process.env.EVAL_BASE ?? 'eval/results/2026-12-03-retrieval-candidates20.json';
  // EVAL_LIMIT=5：只跑前幾題，先確認流程（不寫結果檔）
  const limit = process.env.EVAL_LIMIT ? Number(process.env.EVAL_LIMIT) : undefined;
  const questions = (JSON.parse(await readFile('eval/questions.json', 'utf8')) as EvalQuestion[]).slice(0, limit);
  const base = new Map((JSON.parse(await readFile(basePath, 'utf8')) as { raw: BaseRaw[] }).raw.map((item) => [item.q, item]));
  if (questions.some((question) => !base.has(question.q))) throw new Error(`${basePath} 缺少部分題目，請先用 EVAL_CANDIDATES=20 重跑檢索評測`);

  // 1. 每題改寫一次（同時跑幾題）
  const rewrites: RewriteRaw[] = new Array(questions.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < questions.length) {
        const index = next++;
        rewrites[index] = await withRetry(() => rewriteOne(questions[index].q));
      }
    }),
  );

  // 2. 各種合併方式
  const results = STRATEGIES.map(({ name, combine }) => {
    const samples: RetrievalSample[] = questions.map((question, index) => ({ expected: question.expected, retrieved: combine(base.get(question.q) as BaseRaw, rewrites[index]) }));
    const groups = Object.fromEntries(GROUPS.map((group) => [group.name, summarizeRetrieval(samples.filter((_, index) => group.filter(questions[index])))]));
    return { name, groups };
  });

  const fixed = (value: number | null) => (value === null ? null : Number(value.toFixed(3)));
  for (const group of GROUPS) {
    console.log(group.name);
    console.table(
      results.map(({ name, groups }) => ({
        設定: name,
        'Recall@5': fixed(groups[group.name].recallAt5),
        'Recall@8': fixed(groups[group.name].recallAt8),
        'Hit@5': fixed(groups[group.name].hitAt5),
        MRR: fixed(groups[group.name].mrr),
        查不到題卻回傳條文: fixed(groups[group.name].unanswerableRetrievedRate),
      })),
    );
  }
  const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const usage = {
    avgInputTokens: Math.round(mean(rewrites.map((item) => item.inputTokens))),
    avgOutputTokens: Math.round(mean(rewrites.map((item) => item.outputTokens))),
    avgLatencyMs: Math.round(mean(rewrites.map((item) => item.latencyMs))),
    failed: rewrites.filter((item) => item.rewrite === null).length,
  };
  console.log('改寫用量', usage);

  if (limit !== undefined) {
    console.log(rewrites.map((item) => `${item.q} → ${item.rewrite}`).join('\n'));
    return;
  }
  const date = new Date().toISOString().slice(0, 10);
  await mkdir('eval/results', { recursive: true });
  const label = process.env.EVAL_LABEL ? `-${process.env.EVAL_LABEL.replace(/[^\w-]/g, '')}` : '';
  const file = `eval/results/${date}-rewrite${label}.json`;
  await writeFile(file, `${JSON.stringify({ date, model: REWRITE_MODEL, base: basePath, questionCount: questions.length, usage, results, raw: rewrites }, null, 2)}\n`, 'utf8');
  console.log(`結果已寫入 ${file}`);

  expect(rewrites.every(Boolean)).toBe(true);
});

/**
 * 依預測的法規分別檢索的評測（PLAN.md §6.3）：改寫時 LLM 寫出的法規名稱（eval/results/<日期>-rewrite.json），
 * 決定要在哪幾部法規裡各自做向量檢索，保證每部預測到的法規都有名額。不呼叫 LLM。
 *
 *   EVAL_REWRITE=eval/results/2026-12-03-rewrite.json pnpm eval law-scoped
 *
 * 每題算一次原問題的向量（embedding），條文向量一次從資料庫讀下來在本機算餘弦相似度，不改資料庫。
 * raw 存每題在每部法規裡的前 10 條與相似度，供離線比較其他合併方式。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { articleKey } from '@/lib/article-ref';
import { embedQuery } from '@/lib/embed';
import { extractLawNames } from '@/lib/query-rewrite';
import { summarizeRetrieval, type RetrievalSample } from '@/lib/retrieval-metrics';
import { VECTOR_ONLY } from '@/lib/retrieval-settings';
import { reciprocalRankFusion } from '@/lib/rrf';
import { createAdminClient } from '@/lib/supabase';

const LIMIT = 8;
const PER_LAW = 10;
const QUESTION_DELAY_MS = 700;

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

interface Raw {
  q: string;
  laws: string[];
  exact: string[];
  /** 每部法規裡相似度前 PER_LAW 條 */
  byLaw: Record<string, Scored[]>;
}

const GROUPS: { name: string; filter: (question: EvalQuestion) => boolean }[] = [
  { name: '全部', filter: () => true },
  { name: '自擬', filter: (question) => question.source === 'self' },
  { name: '勞動部原問法', filter: (question) => question.source === 'mol' && question.type !== 'colloquial' },
  { name: '勞動部口語版', filter: (question) => question.source === 'mol' && question.type === 'colloquial' },
];

const lawOf = (key: string) => key.slice(0, key.indexOf(':'));
const passes = (item: Scored) => item.similarity >= VECTOR_ONLY.minSimilarity;
const global = (raw: Raw) =>
  Object.values(raw.byLaw)
    .flat()
    .sort((a, b) => b.similarity - a.similarity)
    .filter(passes);
const withExact = (exact: readonly string[], keys: readonly string[]) => [...new Set([...exact, ...keys])].slice(0, LIMIT);

/** 預測到的法規各保證 m 條（相似度前 m 條、過門檻），其餘名額照整體相似度；最後依相似度排序 */
function reserve(raw: Raw, perLaw: number, maxLaws: number): string[] {
  const required = raw.laws.slice(0, maxLaws).flatMap((law) => (raw.byLaw[law] ?? []).filter(passes).slice(0, perLaw));
  const slots = LIMIT - raw.exact.length;
  const chosen = new Map<string, Scored>(required.slice(0, Math.max(slots, 0)).map((item) => [item.key, item]));
  for (const item of global(raw)) {
    if (chosen.size >= slots) break;
    if (!raw.exact.includes(item.key)) chosen.set(item.key, item);
  }
  return withExact(
    raw.exact,
    [...chosen.values()].sort((a, b) => b.similarity - a.similarity).map((item) => item.key),
  );
}

const STRATEGIES: { name: string; combine: (raw: Raw) => string[] }[] = [
  {
    name: '整體向量（現在）',
    combine: (raw) =>
      withExact(
        raw.exact,
        global(raw).map((item) => item.key),
      ),
  },
  { name: '預測法規各保證 1 條（最多 2 部）', combine: (raw) => reserve(raw, 1, 2) },
  { name: '預測法規各保證 2 條（最多 2 部）', combine: (raw) => reserve(raw, 2, 2) },
  { name: '預測法規各保證 1 條（最多 3 部）', combine: (raw) => reserve(raw, 1, 3) },
  { name: '預測法規各保證 2 條（最多 3 部）', combine: (raw) => reserve(raw, 2, 3) },
  {
    name: 'RRF：整體 + 各預測法規',
    combine: (raw) =>
      withExact(
        raw.exact,
        reciprocalRankFusion([global(raw).map((item) => item.key), ...raw.laws.map((law) => (raw.byLaw[law] ?? []).filter(passes).map((item) => item.key))], 60).map((item) => item.key),
      ),
  },
  {
    name: '只在預測法規裡找',
    combine: (raw) =>
      withExact(
        raw.exact,
        global(raw)
          .filter((item) => raw.laws.length === 0 || raw.laws.includes(lawOf(item.key)))
          .map((item) => item.key),
      ),
  },
];

const parseVector = (text: string): number[] => JSON.parse(text) as number[];
const dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, value, index) => sum + value * b[index], 0);
const norm = (a: readonly number[]) => Math.sqrt(dot(a, a));

it('依預測的法規分別檢索', async () => {
  const rewritePath = process.env.EVAL_REWRITE ?? 'eval/results/2026-12-03-rewrite.json';
  const basePath = process.env.EVAL_BASE ?? 'eval/results/2026-12-03-retrieval-candidates20.json';
  const questions = JSON.parse(await readFile('eval/questions.json', 'utf8')) as EvalQuestion[];
  const rewrites = new Map((JSON.parse(await readFile(rewritePath, 'utf8')) as { raw: { q: string; rewrite: string | null }[] }).raw.map((item) => [item.q, item.rewrite]));
  const base = new Map((JSON.parse(await readFile(basePath, 'utf8')) as { raw: { q: string; exact: string[]; vector: Scored[] }[] }).raw.map((item) => [item.q, item]));

  // 1. 條文向量（依款切分的條文有多列，取最高分那列，和 match_articles_vector 相同）
  const { data, error } = await createAdminClient().from('law_articles').select('law_name, article_no, embedding').not('embedding', 'is', null).range(0, 1999);
  if (error) throw new Error(`讀取條文向量失敗：${error.message}`);
  const articles = data.map((row) => {
    const vector = parseVector(row.embedding as string);
    return { key: articleKey(row.law_name, row.article_no), vector, norm: norm(vector) };
  });

  // 2. 每題算原問題向量，在每部法規裡取前 PER_LAW 條
  const raws: Raw[] = [];
  let mismatched = 0;
  for (const [index, question] of questions.entries()) {
    if (index > 0) await new Promise((resolve) => setTimeout(resolve, QUESTION_DELAY_MS));
    const query = await embedQuery(question.q);
    const queryNorm = norm(query);
    const best = new Map<string, number>();
    for (const article of articles) {
      const similarity = dot(query, article.vector) / (queryNorm * article.norm);
      best.set(article.key, Math.max(best.get(article.key) ?? -1, similarity));
    }
    const byLaw: Record<string, Scored[]> = {};
    for (const [key, similarity] of best) (byLaw[lawOf(key)] ??= []).push({ key, similarity: Number(similarity.toFixed(3)) });
    for (const law of Object.keys(byLaw)) byLaw[law] = byLaw[law].sort((a, b) => b.similarity - a.similarity).slice(0, PER_LAW);

    const baseRaw = base.get(question.q);
    const raw: Raw = { q: question.q, laws: extractLawNames(rewrites.get(question.q) ?? ''), exact: baseRaw?.exact ?? [], byLaw };
    // 檢查：本機算的整體前 5 名要和資料庫檢索的結果一致（相似度很接近時順序可能不同）
    const localTop = new Set(
      global({ ...raw, byLaw })
        .slice(0, 5)
        .map((item) => item.key),
    );
    if (baseRaw && baseRaw.vector.slice(0, 5).some((item) => item.similarity >= VECTOR_ONLY.minSimilarity && !localTop.has(item.key))) mismatched++;
    raws.push(raw);
  }
  console.log(`本機算的前 5 名和資料庫不一致的題數：${mismatched} / ${questions.length}`);

  // 3. 各種合併方式
  const results = STRATEGIES.map(({ name, combine }) => {
    const samples: RetrievalSample[] = questions.map((question, index) => ({ expected: question.expected, retrieved: combine(raws[index]) }));
    const groups = Object.fromEntries(GROUPS.map((group) => [group.name, summarizeRetrieval(samples.filter((_, index) => group.filter(questions[index])))]));
    return { name, groups, perQuestion: samples.map((sample, index) => ({ q: questions[index].q, retrieved: sample.retrieved })) };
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

  const date = new Date().toISOString().slice(0, 10);
  await mkdir('eval/results', { recursive: true });
  const label = process.env.EVAL_LABEL ? `-${process.env.EVAL_LABEL.replace(/[^\w-]/g, '')}` : '';
  const file = `eval/results/${date}-law-scoped${label}.json`;
  await writeFile(
    file,
    `${JSON.stringify({ date, rewrite: rewritePath, questionCount: questions.length, mismatched, results: results.map(({ name, groups }) => ({ name, groups })), raw: raws }, null, 2)}\n`,
    'utf8',
  );
  console.log(`結果已寫入 ${file}`);

  expect(raws).toHaveLength(questions.length);
});

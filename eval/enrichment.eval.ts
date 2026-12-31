/**
 * 條文檢索文字擴充的評測（PLAN.md §6.3）：把引用這條的勞動部問答問題、函釋主旨補進條文的檢索文字（lib/article-enrichment.ts），
 * 在本機重算條文向量後比較檢索結果。不改資料庫、不呼叫 LLM。
 *
 *   pnpm eval enrichment
 *
 * 要花 embedding 額度：擴充後內容有變的條文各算一次（三種擴充方式分開算），加上每題的問題向量；
 * 都快取在 eval/.cache/（不進版控），重跑時不重算。執行前先跟使用者確認。
 *
 * 公平比較：資料庫裡的勞動部問答不含 held-out（lib/mol-faq.ts 的 isHeldOut），用那些問答出的評測題目會直接命中補進去的問題，
 * 所以主要看自擬題與 held-out 的勞動部題目；其餘勞動部題目另列，僅供參考。
 * 2026-12-31 起 held-out 也放進資料庫，這個試驗已經沒辦法公平比較（結果只留 2026-12-03 那次），執行時會直接停下。
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { articleKey } from '@/lib/article-ref';
import { buildEnrichedSearchText, faqCitedKeys } from '@/lib/article-enrichment';
import { embedDocuments, embedQuery } from '@/lib/embed';
import { isHeldOut } from '@/lib/mol-faq';
import { recallAt, summarizeRetrieval, type RetrievalSample } from '@/lib/retrieval-metrics';
import { VECTOR_ONLY } from '@/lib/retrieval-settings';
import { createAdminClient } from '@/lib/supabase';

const LIMIT = 8;
const CACHE_DIR = 'eval/.cache/enrichment';
/** embedding 免費額度每分鐘 100 次（批次中每一條都算一次），和同步腳本一樣每批 80 條、批與批之間等 61 秒 */
const BATCH_SIZE = 80;
const BATCH_DELAY_MS = 61_000;
const QUESTION_DELAY_MS = 700;

interface EvalQuestion {
  q: string;
  expected: string[];
  type: string;
  source: 'self' | 'mol';
  molId?: string;
}

interface Row {
  key: string;
  searchText: string;
  embedding: number[];
}

type Variant = 'none' | 'faq' | 'interp' | 'both';
const VARIANTS: { variant: Variant; name: string }[] = [
  { variant: 'none', name: '原本（現在）' },
  { variant: 'faq', name: '補問答問題' },
  { variant: 'interp', name: '補函釋主旨' },
  { variant: 'both', name: '補問答問題 + 函釋主旨' },
];

const GROUPS: { name: string; filter: (question: EvalQuestion) => boolean }[] = [
  { name: '自擬', filter: (question) => question.source === 'self' },
  { name: '勞動部 held-out 原問法', filter: (question) => question.source === 'mol' && question.type !== 'colloquial' && isHeldOut(question.molId ?? '') },
  { name: '勞動部 held-out 口語版', filter: (question) => question.source === 'mol' && question.type === 'colloquial' && isHeldOut(question.molId ?? '') },
  { name: '勞動部（問答在資料庫，僅供參考）', filter: (question) => question.source === 'mol' && !isHeldOut(question.molId ?? '') },
];

const sha = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);
const dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, value, index) => sum + value * b[index], 0);
const norm = (a: readonly number[]) => Math.sqrt(dot(a, a));
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function loadCache(file: string): Promise<Record<string, number[]>> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as Record<string, number[]>;
  } catch {
    return {};
  }
}

it('條文檢索文字擴充', async () => {
  const supabase = createAdminClient();
  const basePath = process.env.EVAL_BASE ?? 'eval/results/2026-12-03-retrieval-candidates20.json';
  const questions = JSON.parse(await readFile('eval/questions.json', 'utf8')) as EvalQuestion[];
  const exactOf = new Map((JSON.parse(await readFile(basePath, 'utf8')) as { raw: { q: string; exact: string[] }[] }).raw.map((item) => [item.q, item.exact]));

  // 1. 條文（依款切分的條文有多列）、問答、函釋
  const articles = await supabase.from('law_articles').select('law_name, article_no, search_text, embedding').not('embedding', 'is', null).range(0, 1999);
  if (articles.error) throw new Error(`讀取條文失敗：${articles.error.message}`);
  const rows: Row[] = articles.data.map((row) => ({ key: articleKey(row.law_name, row.article_no), searchText: row.search_text, embedding: JSON.parse(row.embedding as string) as number[] }));

  const faqs = await supabase.from('mol_faqs').select('id, question, answer');
  if (faqs.error) throw new Error(`讀取問答失敗：${faqs.error.message}`);
  if (faqs.data.some((faq) => isHeldOut(faq.id))) throw new Error('資料庫裡有 held-out 的問答（2026-12-31 起全部放進去），這個試驗沒辦法公平比較');
  const faqQuestions = new Map<string, string[]>();
  for (const faq of faqs.data) for (const key of faqCitedKeys(faq.answer)) faqQuestions.set(key, [...(faqQuestions.get(key) ?? []), faq.question]);

  const interps = await supabase.from('mol_interpretations').select('subject, related_keys, issued_on').order('issued_on', { ascending: false, nullsFirst: false }).range(0, 4999);
  if (interps.error) throw new Error(`讀取函釋失敗：${interps.error.message}`);
  const interpSubjects = new Map<string, string[]>();
  for (const interp of interps.data) for (const key of interp.related_keys) interpSubjects.set(key, [...(interpSubjects.get(key) ?? []), interp.subject]);

  const textOf = (row: Row, variant: Variant) =>
    variant === 'none'
      ? row.searchText
      : buildEnrichedSearchText(row.searchText, variant === 'interp' ? [] : (faqQuestions.get(row.key) ?? []), variant === 'faq' ? [] : (interpSubjects.get(row.key) ?? []));

  // 2. 擴充後內容有變的條文重算向量（快取）
  await mkdir(CACHE_DIR, { recursive: true });
  const docCacheFile = `${CACHE_DIR}/documents.json`;
  const docCache = await loadCache(docCacheFile);
  const pending = [...new Set(VARIANTS.flatMap(({ variant }) => rows.map((row) => textOf(row, variant)).filter((text, index) => text !== rows[index].searchText)))].filter(
    (text) => !docCache[sha(text)],
  );
  console.log(`需要重算的條文向量：${pending.length} 條`);
  for (let start = 0; start < pending.length; start += BATCH_SIZE) {
    if (start > 0) await sleep(BATCH_DELAY_MS);
    const batch = pending.slice(start, start + BATCH_SIZE);
    const vectors = await embedDocuments(batch);
    batch.forEach((text, index) => (docCache[sha(text)] = vectors[index]));
    await writeFile(docCacheFile, JSON.stringify(docCache), 'utf8');
  }

  // 3. 問題向量（快取）
  const questionCacheFile = `${CACHE_DIR}/questions.json`;
  const questionCache = await loadCache(questionCacheFile);
  for (const question of questions) {
    if (questionCache[sha(question.q)]) continue;
    questionCache[sha(question.q)] = await embedQuery(question.q);
    await writeFile(questionCacheFile, JSON.stringify(questionCache), 'utf8');
    await sleep(QUESTION_DELAY_MS);
  }

  // 4. 每種擴充方式各自排序（依款切分的條文取最高分那列）
  const retrieve = (variant: Variant, question: EvalQuestion) => {
    const query = questionCache[sha(question.q)];
    const queryNorm = norm(query);
    const best = new Map<string, number>();
    for (const row of rows) {
      const text = textOf(row, variant);
      const vector = text === row.searchText ? row.embedding : docCache[sha(text)];
      const similarity = dot(query, vector) / (queryNorm * norm(vector));
      best.set(row.key, Math.max(best.get(row.key) ?? -1, similarity));
    }
    const ranked = [...best.entries()]
      .filter(([, similarity]) => similarity >= VECTOR_ONLY.minSimilarity)
      .sort((a, b) => b[1] - a[1])
      .map(([key]) => key);
    return [...new Set([...(exactOf.get(question.q) ?? []), ...ranked])].slice(0, LIMIT);
  };

  const retrieved = Object.fromEntries(VARIANTS.map(({ variant }) => [variant, questions.map((question) => retrieve(variant, question))])) as Record<Variant, string[][]>;
  const results = VARIANTS.map(({ variant, name }) => {
    const samples: RetrievalSample[] = questions.map((question, index) => ({ expected: question.expected, retrieved: retrieved[variant][index] }));
    const groups = Object.fromEntries(GROUPS.map((group) => [group.name, summarizeRetrieval(samples.filter((_, index) => group.filter(questions[index])))]));
    // 和原本比，自擬與 held-out 題目 Recall@8 變好、變差的題數
    const fair = questions.map((question, index) => ({ question, index })).filter(({ question }) => question.expected.length > 0 && (question.source === 'self' || isHeldOut(question.molId ?? '')));
    const diffs = fair.map(
      ({ question, index }) => recallAt({ expected: question.expected, retrieved: retrieved[variant][index] }, 8) - recallAt({ expected: question.expected, retrieved: retrieved.none[index] }, 8),
    );
    return { name, groups, better: diffs.filter((diff) => diff > 0).length, worse: diffs.filter((diff) => diff < 0).length };
  });

  const fixed = (value: number | null) => (value === null ? null : Number(value.toFixed(3)));
  for (const group of GROUPS) {
    console.log(group.name);
    console.table(
      results.map(({ name, groups }) => ({
        設定: name,
        題數: groups[group.name].answerableCount,
        'Recall@5': fixed(groups[group.name].recallAt5),
        'Recall@8': fixed(groups[group.name].recallAt8),
        'Hit@5': fixed(groups[group.name].hitAt5),
        MRR: fixed(groups[group.name].mrr),
        查不到題卻回傳條文: fixed(groups[group.name].unanswerableRetrievedRate),
      })),
    );
  }
  console.table(results.map(({ name, better, worse }) => ({ 設定: name, '變好（自擬 + held-out）': better, 變差: worse })));
  const enrichedCount = (variant: Variant) => new Set(rows.filter((row) => textOf(row, variant) !== row.searchText).map((row) => row.key)).size;
  const coverage = Object.fromEntries(VARIANTS.map(({ variant }) => [variant, enrichedCount(variant)]));
  console.log('有擴充的條文數', coverage);

  const date = new Date().toISOString().slice(0, 10);
  const file = `eval/results/${date}-enrichment.json`;
  const perQuestion = questions.map((question, index) => ({ q: question.q, ...Object.fromEntries(VARIANTS.map(({ variant }) => [variant, retrieved[variant][index]])) }));
  await writeFile(file, `${JSON.stringify({ date, questionCount: questions.length, coverage, results, perQuestion }, null, 2)}\n`, 'utf8');
  console.log(`結果已寫入 ${file}`);

  expect(results).toHaveLength(VARIANTS.length);
});

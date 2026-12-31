/**
 * 直接顯示勞動部問答原文的門檻評測（PLAN.md §8 第 16 步）：每題只跑問答的向量檢索，不呼叫 LLM。
 *
 *   pnpm eval faq-direct
 *
 * 看兩件事：
 * - 命中率：勞動部題目（原問法、口語版）第一名是不是自己那則問答，在各種門檻下有幾題會直接顯示
 * - 誤判：直接顯示的卻不是自己那則（勞動部題目），或自擬題過了門檻（列出來人工看是不是真的同一題）
 * 另外算出幾則問答引用的法規在問答更新後修正過（要加「法規已修正」的提醒）。
 *
 * 題目向量快取在 eval/.cache/faq-direct/（不進版控），會先沿用 eval/.cache/enrichment/ 的快取，沒有的才算（花 embedding 額度）。
 * 結果寫入 eval/results/<日期>-faq-direct.json。
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { faqCitedKeys } from '@/lib/article-enrichment';
import { embedQuery, toPgVector } from '@/lib/embed';
import { lawsAmendedAfter, pickDirectFaq } from '@/lib/faq-direct';
import { isHeldOut } from '@/lib/mol-faq';
import { createAdminClient } from '@/lib/supabase';

interface EvalQuestion {
  q: string;
  type: string;
  source: 'self' | 'mol';
  molId?: string;
}

const CACHE_DIR = 'eval/.cache/faq-direct';
const SEED_CACHE = 'eval/.cache/enrichment/questions.json';
const QUESTION_DELAY_MS = 700;
/** 每題取前幾則問答（判斷只用前兩名，多取一則留在結果檔參考） */
const MATCH_COUNT = 3;
const THRESHOLDS = Array.from({ length: 18 }, (_, index) => Number((0.8 + index * 0.01).toFixed(2)));
const MARGINS = [0, 0.02, 0.03, 0.05];

const sha = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const round = (value: number) => Number(value.toFixed(4));

async function loadCache(file: string): Promise<Record<string, number[]>> {
  return existsSync(file) ? (JSON.parse(await readFile(file, 'utf8')) as Record<string, number[]>) : {};
}

/** 分組：勞動部題目依問法分，held-out 那組另列；自擬題是「不應該直接顯示」的對照 */
const GROUPS: { name: string; filter: (question: EvalQuestion) => boolean }[] = [
  { name: '勞動部原問法', filter: (question) => question.source === 'mol' && question.type !== 'colloquial' },
  { name: '勞動部口語版', filter: (question) => question.source === 'mol' && question.type === 'colloquial' },
  { name: 'held-out 口語版', filter: (question) => question.source === 'mol' && question.type === 'colloquial' && isHeldOut(question.molId ?? '') },
  { name: '自擬', filter: (question) => question.source === 'self' },
];

it('直接顯示原文：門檻與差距', async () => {
  const supabase = createAdminClient();
  const questions = JSON.parse(await readFile('eval/questions.json', 'utf8')) as EvalQuestion[];

  // 1. 題目向量（先沿用 enrichment 的快取）
  await mkdir(CACHE_DIR, { recursive: true });
  const cacheFile = `${CACHE_DIR}/questions.json`;
  const cache = { ...(await loadCache(SEED_CACHE)), ...(await loadCache(cacheFile)) };
  let embedded = 0;
  for (const question of questions) {
    if (cache[sha(question.q)]) continue;
    cache[sha(question.q)] = await embedQuery(question.q);
    embedded++;
    await writeFile(cacheFile, JSON.stringify(cache), 'utf8');
    await sleep(QUESTION_DELAY_MS);
  }
  await writeFile(cacheFile, JSON.stringify(cache), 'utf8');

  // 2. 每題的問答檢索（和線上同一個 RPC）
  const faqs = await supabase.from('mol_faqs').select('id, question, answer, mol_updated_at');
  if (faqs.error) throw new Error(`讀取問答失敗：${faqs.error.message}`);
  const faqIds = new Set(faqs.data.map((faq) => faq.id));
  const rows: { q: string; type: string; source: string; molId: string | null; ownInDb: boolean; top: { id: string; question: string; similarity: number }[] }[] = [];
  for (const question of questions) {
    const { data, error } = await supabase.rpc('match_faqs_vector', { query_embedding: toPgVector(cache[sha(question.q)]), match_count: MATCH_COUNT });
    if (error) throw new Error(`問答檢索失敗：${error.message}`);
    rows.push({
      q: question.q,
      type: question.type,
      source: question.source,
      molId: question.molId ?? null,
      // 自己那則問答在資料庫裡才算得上「應該命中」
      ownInDb: question.molId !== undefined && faqIds.has(question.molId),
      top: data.map((row) => ({ id: row.id, question: row.question, similarity: round(row.similarity) })),
    });
  }

  // 3. 每種門檻與差距的命中、誤判
  const grid = MARGINS.flatMap((minMargin) =>
    THRESHOLDS.map((minSimilarity) => {
      const groups = Object.fromEntries(
        GROUPS.map((group) => {
          const members = rows.filter((_, index) => group.filter(questions[index]));
          const picked = members.map((row) => ({ row, pick: pickDirectFaq(row.top, { minSimilarity, minMargin }) })).filter(({ pick }) => pick !== null);
          const correct = picked.filter(({ row, pick }) => row.ownInDb && pick?.id === row.molId).length;
          return [
            group.name,
            { count: members.length, shown: picked.length, correct, wrong: picked.length - correct, hitRate: round(correct / Math.max(members.filter((row) => row.ownInDb).length, 1)) },
          ];
        }),
      );
      return { minSimilarity, minMargin, groups };
    }),
  );

  // 4. 問答引用的法規在問答更新後修正過的
  const laws = await supabase.from('law_articles').select('law_name, law_modified_at').range(0, 4999);
  if (laws.error) throw new Error(`讀取條文失敗：${laws.error.message}`);
  const lawModified = new Map(laws.data.map((row) => [row.law_name, row.law_modified_at]));
  const amended = faqs.data.map((faq) => ({ id: faq.id, updated: faq.mol_updated_at, laws: lawsAmendedAfter(faqCitedKeys(faq.answer), faq.mol_updated_at, lawModified) }));
  const amendedCount = amended.filter((faq) => faq.laws.length > 0).length;

  const date = new Date().toISOString().slice(0, 10);
  await mkdir('eval/results', { recursive: true });
  await writeFile(
    `eval/results/${date}-faq-direct.json`,
    `${JSON.stringify({ date, questionCount: questions.length, embedded, faqCount: faqs.data.length, lawModified: Object.fromEntries(lawModified), amendedCount, amended: amended.filter((faq) => faq.laws.length > 0), grid, rows }, null, 2)}\n`,
    'utf8',
  );

  console.log(`題目 ${questions.length} 題（新算向量 ${embedded} 題），問答 ${faqs.data.length} 則；引用的法規在問答更新後修正過的問答 ${amendedCount} 則`);
  for (const minMargin of MARGINS) {
    console.log(`\n差距 ≥ ${minMargin}`);
    console.table(
      grid
        .filter((cell) => cell.minMargin === minMargin)
        .map((cell) => ({
          門檻: cell.minSimilarity,
          ...Object.fromEntries(
            Object.entries(cell.groups).map(([name, group]) => [name, name === '自擬' ? `顯示 ${group.shown}` : `命中 ${group.correct}／錯 ${group.wrong}（${Math.round(group.hitRate * 100)}%）`]),
          ),
        })),
    );
  }
  expect(rows).toHaveLength(questions.length);
});

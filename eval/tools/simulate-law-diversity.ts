/**
 * 離線模擬「同一部法規限制名額」（PLAN.md §6.3）：不連資料庫、不呼叫 embedding。
 *
 *   pnpm exec tsx eval/tools/simulate-law-diversity.ts eval/results/<日期>-retrieval-candidates20.json
 *
 * 用檢索評測存下的原始結果（EVAL_CANDIDATES=20：每題向量前 20 條與相似度），比較：
 * - 現在：條號精確比對 + 向量前 8 條
 * - 名額上限：依相似度依序放入，同一部法規最多 k 條，放不下的等其他法規都放完再依序補
 * - 保留名額：前 8 - r 條照相似度，最後 r 條給前面還沒出現的法規裡相似度最高的條文
 */
import { readFile } from 'node:fs/promises';
import { hitAt, recallAt, reciprocalRank, type RetrievalSample } from '@/lib/retrieval-metrics';
import { VECTOR_ONLY } from '@/lib/retrieval-settings';

interface RawQuestion {
  q: string;
  expected: string[];
  exact: string[];
  vector: { key: string; similarity: number }[];
}

interface QuestionMeta {
  q: string;
  source: 'self' | 'mol';
  type: string;
}

interface RetrievalResultFile {
  raw: RawQuestion[];
  configs: { perQuestion: QuestionMeta[] }[];
}

const LIMIT = 8;
const lawOf = (key: string) => key.slice(0, key.indexOf(':'));

/** 線上設定：條號精確比對排最前面，接著向量（低於門檻的去掉），去重 */
function baseOrder(question: RawQuestion): string[] {
  const keys = [...question.exact, ...question.vector.filter((item) => item.similarity >= VECTOR_ONLY.minSimilarity).map((item) => item.key)];
  return [...new Set(keys)];
}

function capPerLaw(order: readonly string[], exactCount: number, cap: number): string[] {
  const exact = order.slice(0, exactCount);
  const picked = [...exact];
  const deferred: string[] = [];
  for (const key of order.slice(exactCount)) {
    if (picked.length >= LIMIT) break;
    if (picked.filter((other) => lawOf(other) === lawOf(key)).length < cap) picked.push(key);
    else deferred.push(key);
  }
  return [...picked, ...deferred].slice(0, LIMIT);
}

function reserveOtherLaws(order: readonly string[], reserved: number): string[] {
  const head = order.slice(0, LIMIT - reserved);
  const laws = new Set(head.map(lawOf));
  const extra: string[] = [];
  for (const key of order.slice(LIMIT - reserved)) {
    if (extra.length >= reserved) break;
    if (!laws.has(lawOf(key))) {
      extra.push(key);
      laws.add(lawOf(key));
    }
  }
  const rest = order.slice(LIMIT - reserved).filter((key) => !extra.includes(key));
  return [...head, ...extra, ...rest].slice(0, LIMIT);
}

const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const percent = (value: number) => Number((100 * value).toFixed(1));

async function main(): Promise<void> {
  const file = process.argv[2];
  if (!file) throw new Error('請指定 EVAL_CANDIDATES=20 跑出的檢索結果檔');
  const result = JSON.parse(await readFile(file, 'utf8')) as RetrievalResultFile;
  if (result.raw.every((question) => question.vector.length <= 8)) throw new Error('結果檔每題只有 8 條候選，請用 EVAL_CANDIDATES=20 重跑檢索評測');
  const meta = new Map(result.configs[0].perQuestion.map((question) => [question.q, question]));

  const strategies: [string, (question: RawQuestion) => string[]][] = [['現在', (question) => baseOrder(question).slice(0, LIMIT)]];
  for (const cap of [3, 4, 5, 6]) strategies.push([`同一部法規最多 ${cap} 條`, (question) => capPerLaw(baseOrder(question), question.exact.length, cap)]);
  for (const reserved of [1, 2, 3]) strategies.push([`最後 ${reserved} 條保留給其他法規`, (question) => reserveOtherLaws(baseOrder(question), reserved)]);

  const groups: [string, (question: QuestionMeta) => boolean][] = [
    ['勞動部原問法', (question) => question.source === 'mol' && question.type !== 'colloquial'],
    ['勞動部口語版', (question) => question.source === 'mol' && question.type === 'colloquial'],
    ['自擬', (question) => question.source === 'self'],
  ];

  const answerable = result.raw.filter((question) => question.expected.length > 0);
  const rows = strategies.map(([name, apply]) => {
    const row: Record<string, string | number> = { 設定: name };
    for (const [group, filter] of groups) {
      const samples: RetrievalSample[] = answerable.filter((question) => filter(meta.get(question.q) as QuestionMeta)).map((question) => ({ expected: question.expected, retrieved: apply(question) }));
      row[`${group} R@5`] = percent(mean(samples.map((sample) => recallAt(sample, 5))));
      row[`${group} R@8`] = percent(mean(samples.map((sample) => recallAt(sample, 8))));
      row[`${group} H@5`] = percent(mean(samples.map((sample) => hitAt(sample, 5))));
      row[`${group} MRR`] = Number(mean(samples.map(reciprocalRank)).toFixed(3));
    }
    return row;
  });
  console.table(rows);

  // 每種設定相對現在：Recall@8 變好、變差的題數
  const base = new Map(answerable.map((question) => [question.q, recallAt({ expected: question.expected, retrieved: strategies[0][1](question) }, 8)]));
  for (const [name, apply] of strategies.slice(1)) {
    const diffs = answerable.map((question) => recallAt({ expected: question.expected, retrieved: apply(question) }, 8) - (base.get(question.q) ?? 0));
    console.log(`${name}：Recall@8 變好 ${diffs.filter((diff) => diff > 0).length} 題、變差 ${diffs.filter((diff) => diff < 0).length} 題`);
  }

  // 前 20 條候選裡有沒有預期條文（擴大候選的上限）
  const within = (count: number) =>
    percent(
      mean(
        answerable
          .filter((question) => meta.get(question.q)?.source === 'mol')
          .map((question) => recallAt({ expected: question.expected, retrieved: [...new Set([...question.exact, ...question.vector.slice(0, count).map((item) => item.key)])] }, 99)),
      ),
    );
  console.log(`勞動部題目，預期條文出現在向量前 8 / 12 / 20 條：${within(8)}% / ${within(12)}% / ${within(20)}%`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});

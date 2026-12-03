/**
 * 離線模擬「沿著條文內文的引用補檢索」（PLAN.md §6.3）：不連資料庫、不呼叫 embedding。
 *
 *   pnpm exec tsx eval/tools/simulate-article-links.ts [eval/results/<檢索結果>.json]
 *
 * 用檢索評測存下的線上設定結果（純向量 + 條號精確比對），從前 n 名條文內文引用的條號補最多 max 條，
 * 比較三種放法：插在引用它的條文後面、換掉最後幾名、加在第 8 名後面。條文內容取自 fixtures/。
 * 2026-12-03 的結果：效果有限，沒有採用。
 */
import { readFile } from 'node:fs/promises';
import { articleKey } from '@/lib/article-ref';
import { referencedArticleKeys } from '@/lib/article-links';
import { chunkLaw } from '@/lib/chunk';
import { parseLawRecords } from '@/lib/law-record';
import { LAWS } from '@/lib/laws';
import { hitAt, recallAt, reciprocalRank, type RetrievalSample } from '@/lib/retrieval-metrics';

interface PerQuestion {
  source: 'self' | 'mol';
  type: string;
  expected: string[];
  retrieved: string[];
}

interface RetrievalResultFile {
  configs: { name: string; perQuestion: PerQuestion[] }[];
}

const LIMIT = 8;
const CONFIG_NAME = '純向量 + 條號精確比對';

const GROUPS: [string, (question: PerQuestion) => boolean][] = [
  ['勞動部原問法', (question) => question.source === 'mol' && question.type !== 'colloquial'],
  ['勞動部口語版', (question) => question.source === 'mol' && question.type === 'colloquial'],
  ['自擬', (question) => question.source === 'self'],
];

async function loadReferences(): Promise<Map<string, string[]>> {
  const references = new Map<string, string[]>();
  for (const law of LAWS) {
    const [record] = parseLawRecords(JSON.parse(await readFile(`fixtures/openfun-moj-law-${law.code}.json`, 'utf8')));
    for (const chunk of chunkLaw(record)) {
      const key = articleKey(chunk.lawName, chunk.articleNo);
      if (!references.has(key)) references.set(key, referencedArticleKeys(chunk.lawName, chunk.articleNo, chunk.content));
    }
  }
  // 只留收錄的條文（刪除的條文不在資料庫）
  for (const [key, keys] of references)
    references.set(
      key,
      keys.filter((target) => references.has(target)),
    );
  return references;
}

const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const percent = (value: number) => Number((100 * value).toFixed(1));

async function main(): Promise<void> {
  const file = process.argv[2] ?? 'eval/results/2026-12-02-retrieval-step12.json';
  const result = JSON.parse(await readFile(file, 'utf8')) as RetrievalResultFile;
  const config = result.configs.find((item) => item.name === CONFIG_NAME);
  if (!config) throw new Error(`結果檔沒有「${CONFIG_NAME}」`);
  const references = await loadReferences();

  const additions = (retrieved: readonly string[], n: number, max: number) => {
    const added: { key: string; from: string }[] = [];
    for (const from of retrieved.slice(0, n)) {
      for (const key of references.get(from) ?? []) {
        if (added.length < max && !retrieved.includes(key) && !added.some((item) => item.key === key)) added.push({ key, from });
      }
    }
    return added;
  };

  const strategies: [string, (retrieved: readonly string[]) => string[]][] = [['現在', (retrieved) => [...retrieved]]];
  for (const n of [1, 2, 3]) {
    for (const max of [1, 2, 3]) {
      strategies.push([
        `前${n}名補${max}條：插在後面`,
        (retrieved) => {
          const added = additions(retrieved, n, max);
          return retrieved.flatMap((key) => [key, ...added.filter((item) => item.from === key).map((item) => item.key)]).slice(0, LIMIT);
        },
      ]);
      strategies.push([
        `前${n}名補${max}條：換掉最後幾名`,
        (retrieved) => {
          const added = additions(retrieved, n, max).map((item) => item.key);
          return [...retrieved.slice(0, LIMIT - added.length), ...added];
        },
      ]);
      strategies.push([`前${n}名補${max}條：加在第 8 名後面`, (retrieved) => [...retrieved, ...additions(retrieved, n, max).map((item) => item.key)]]);
    }
  }

  const rows = strategies.map(([name, apply]) => {
    const row: Record<string, string | number> = { 設定: name };
    for (const [group, filter] of GROUPS) {
      const samples: RetrievalSample[] = config.perQuestion
        .filter((question) => filter(question) && question.expected.length > 0)
        .map((question) => ({ expected: question.expected, retrieved: apply(question.retrieved) }));
      row[`${group} R@5`] = percent(mean(samples.map((sample) => recallAt(sample, 5))));
      row[`${group} 送出的全部`] = percent(mean(samples.map((sample) => recallAt(sample, sample.retrieved.length))));
      row[`${group} H@5`] = percent(mean(samples.map((sample) => hitAt(sample, 5))));
      row[`${group} MRR`] = Number(mean(samples.map(reciprocalRank)).toFixed(3));
    }
    row['平均條數'] = Number(mean(config.perQuestion.map((question) => apply(question.retrieved).length)).toFixed(2));
    return row;
  });
  console.table(rows);

  const mol = config.perQuestion.filter((question) => question.source === 'mol' && question.expected.length > 0);
  const added = mol.map((question) => additions(question.retrieved, 2, 2).map((item) => item.key));
  const useful = mol.map((question, index) => added[index].filter((key) => question.expected.includes(key)).length);
  console.log(`前 2 名補 2 條：勞動部 ${mol.length} 題共補 ${added.flat().length} 條，其中 ${mean(useful) * mol.length} 條是預期條文，${useful.filter((count) => count > 0).length} 題變好`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});

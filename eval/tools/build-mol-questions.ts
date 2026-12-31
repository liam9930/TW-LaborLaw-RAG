/**
 * 從勞動部常見問答產生評測題目，寫回 eval/questions.json（PLAN.md §6.2）。
 *
 *   pnpm eval:questions             抓取還沒下載過的頁面（每頁間隔 1 秒），再重新產生題目
 *   pnpm eval:questions --offline   只用已下載的頁面
 *
 * 下載的頁面存在 eval/.cache/mol-faq/（不進版控）。自擬題（source: self）原樣保留。
 * 口語版在 eval/mol-colloquial.json，人工撰寫。
 */
import { readFile, writeFile } from 'node:fs/promises';
import { chunkLaw } from '@/lib/chunk';
import { parseLawRecords } from '@/lib/law-record';
import { LAWS } from '@/lib/laws';
import { createPageLoader, loadFaqEntries } from '../../scripts/mol-faq-source';
import { buildMolQuestions } from './mol-faq';

const CACHE_DIR = 'eval/.cache/mol-faq';
const QUESTIONS_FILE = 'eval/questions.json';
const COLLOQUIAL_FILE = 'eval/mol-colloquial.json';
async function loadValidKeys(): Promise<Set<string>> {
  const keys = new Set<string>();
  for (const law of LAWS) {
    const [record] = parseLawRecords(JSON.parse(await readFile(`fixtures/openfun-moj-law-${law.code}.json`, 'utf8')));
    for (const chunk of chunkLaw(record)) keys.add(`${chunk.lawName}:${chunk.articleNo}`);
  }
  return keys;
}

async function main(): Promise<void> {
  const entries = await loadFaqEntries(createPageLoader(CACHE_DIR, process.argv.includes('--offline') ? 'offline' : 'prefer-cache'), { complete: false });

  const colloquial = JSON.parse(await readFile(COLLOQUIAL_FILE, 'utf8')) as Record<string, string>;
  const { questions, excluded } = buildMolQuestions(entries, colloquial, await loadValidKeys());

  const existing = JSON.parse(await readFile(QUESTIONS_FILE, 'utf8')) as { q: string; source?: string; answerEval?: boolean }[];
  const self = existing.filter((question) => question.source === 'self');
  // 列入回答評測的勞動部題目是人工挑的，重新產生時保留
  const answerEval = new Set(existing.filter((question) => question.source !== 'self' && question.answerEval).map((question) => question.q));
  const merged = questions.map((question) => (answerEval.has(question.q) ? { ...question, answerEval: true } : question));
  await writeFile(QUESTIONS_FILE, `${JSON.stringify([...self, ...merged], null, 2)}\n`, 'utf8');

  const count = (type: string) => questions.filter((question) => question.type === type).length;
  console.log(`勞動部問答 ${entries.length} 題 → 應答 ${count('official')} 題（+ 口語版 ${count('colloquial')} 題）、刻意查不到 ${count('unanswerable')} 題`);
  console.log(`不列入：常見問答專區 ${excluded.filter((e) => e.reason === 'omnibus').length} 頁、沒有引用條號 ${excluded.filter((e) => e.reason === 'uncited').length} 題`);
  console.log(`自擬題 ${self.length} 題保留。已寫入 ${QUESTIONS_FILE}（請再跑 pnpm format）`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

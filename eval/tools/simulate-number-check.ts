/**
 * 離線評估數字檢查（PLAN.md §6.1）：不連資料庫、不呼叫 LLM。
 *
 *   pnpm exec tsx eval/tools/simulate-number-check.ts
 *
 * 用已存下的回答（回答評測與內容正確性評測的結果檔），條文原文取自 fixtures/，列出每個被標出的數字供人工判斷是不是真的錯。
 * 內容正確性評測的結果檔沒有存檢索結果，條號只要能解析出法規就當作通過引用檢查（線上引用正確率 100%）。
 */
import { readFile } from 'node:fs/promises';
import { articleKey } from '@/lib/article-ref';
import { chunkLaw } from '@/lib/chunk';
import { findCitations } from '@/lib/citations';
import { parseLawRecords } from '@/lib/law-record';
import { LAWS } from '@/lib/laws';
import { checkNumbers } from '@/lib/number-check';

interface Sample {
  source: string;
  question: string;
  answer: string;
  retrievedKeys: string[] | null;
}

async function loadContents(): Promise<Map<string, string>> {
  const contents = new Map<string, string>();
  for (const law of LAWS) {
    const [record] = parseLawRecords(JSON.parse(await readFile(`fixtures/openfun-moj-law-${law.code}.json`, 'utf8')));
    for (const chunk of chunkLaw(record)) contents.set(articleKey(chunk.lawName, chunk.articleNo), chunk.content);
  }
  return contents;
}

async function loadSamples(): Promise<Sample[]> {
  const answers = JSON.parse(await readFile('eval/results/2026-12-02-answers-step12.json', 'utf8')) as {
    models: { answers: { question: string; answer: string; retrievedKeys?: string[] }[] }[];
  };
  const judge = JSON.parse(await readFile('eval/results/2026-12-03-judge.json', 'utf8')) as { rows: { q: string; answer: string }[] };
  return [
    ...answers.models.flatMap((model) => model.answers.map((row) => ({ source: '回答評測 12-02', question: row.question, answer: row.answer, retrievedKeys: row.retrievedKeys ?? null }))),
    ...judge.rows.map((row) => ({ source: '內容正確性 12-03', question: row.q, answer: row.answer, retrievedKeys: null })),
  ];
}

async function main(): Promise<void> {
  const contents = await loadContents();
  const samples = await loadSamples();
  let flaggedAnswers = 0;
  let flaggedNumbers = 0;
  let checkedNumbers = 0;
  for (const sample of samples) {
    const parsed = findCitations(sample.answer, new Set());
    const citations = parsed.map((citation) => ({ ...citation, verified: citation.key !== null && (sample.retrievedKeys === null || sample.retrievedKeys.includes(citation.key)) }));
    const { checked, issues } = checkNumbers(sample.answer, citations, contents);
    checkedNumbers += checked;
    if (issues.length === 0) continue;
    flaggedAnswers += 1;
    flaggedNumbers += issues.length;
    console.log(`\n■ [${sample.source}] ${sample.question}`);
    for (const issue of issues) {
      const lineStart = Math.max(sample.answer.lastIndexOf('\n', issue.start) + 1, issue.start - 60);
      const lineEnd = sample.answer.indexOf('\n', issue.end);
      const context = sample.answer.slice(lineStart, lineEnd === -1 ? Math.min(sample.answer.length, issue.end + 60) : Math.min(lineEnd, issue.end + 60));
      console.log(`  - 「${issue.text}」（${issue.canonical}）引用 ${issue.articleKeys.join('、')}`);
      console.log(`    ${context}`);
    }
  }
  console.log(`\n回答 ${samples.length} 則，比對 ${checkedNumbers} 個數字，標出 ${flaggedAnswers} 則、${flaggedNumbers} 個數字`);
}

void main();

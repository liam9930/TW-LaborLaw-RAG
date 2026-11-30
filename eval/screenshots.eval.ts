/**
 * 截圖評測（PLAN.md §8 第 7 步）：模擬截圖 → 看圖模型整理成問題 → 檢索，跟直接用勞動部原問法、口語版檢索比較。
 * 會呼叫看圖模型與 embedding（花額度），執行前先跟使用者確認。
 *
 *   pnpm eval:screenshots        先把 eval/screenshots/cases.json 畫成 PNG（案例有改才需要）
 *   pnpm eval screenshots
 *   EVAL_LABEL=xxx pnpm eval screenshots   結果檔名加上這次改動的名稱
 *
 * 圖片照前端的做法處理（長邊縮到 MAX_SCREENSHOT_SIDE、轉 JPEG），再交給 /api/screenshot 共用的 extractScreenshotQuestion。
 * 結果寫入 eval/results/<日期>-screenshots[-<EVAL_LABEL>].json。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { articleKey } from '@/lib/article-ref';
import { isLongQuestion } from '@/lib/chat-request';
import { SCREENSHOT_MODEL } from '@/lib/llm';
import { retrieve } from '@/lib/retrieve';
import { recallAt, reciprocalRank, summarizeRetrieval, type RetrievalSample } from '@/lib/retrieval-metrics';
import { RETRIEVAL_SETTINGS } from '@/lib/retrieval-settings';
import { fitWithin, MAX_SCREENSHOT_SIDE } from '@/lib/screenshot';
import { extractScreenshotQuestion } from '@/lib/screenshot-extract';
import type { ScreenshotCase } from './tools/screenshot-cases';

interface EvalQuestion {
  q: string;
  expected: string[];
  type: string;
  molId?: string;
}

/** 每次呼叫之間稍等，避免超過每分鐘的請求上限。 */
const CALL_DELAY_MS = 2_000;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Recall@8 需要 8 條，評測時 limit 用 8（線上也是 8）。 */
const SETTINGS = { ...RETRIEVAL_SETTINGS, limit: 8 };

async function retrieveKeys(question: string): Promise<string[]> {
  await sleep(CALL_DELAY_MS);
  return (await retrieve(question, SETTINGS)).map((article) => articleKey(article.lawName, article.articleNo));
}

/** 照前端 compressScreenshot 的做法：長邊縮到上限、白底、JPEG 品質 0.85。 */
async function toUploadedJpeg(path: string): Promise<Uint8Array> {
  const image = sharp(path);
  const { width = 1, height = 1 } = await image.metadata();
  const size = fitWithin(width, height, MAX_SCREENSHOT_SIDE);
  return new Uint8Array(await image.resize(size.width, size.height).flatten({ background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer());
}

const average = (values: readonly (number | undefined)[]) => {
  const numbers = values.filter((value): value is number => value !== undefined);
  return numbers.length === 0 ? null : Math.round(numbers.reduce((sum, value) => sum + value, 0) / numbers.length);
};
const percent = (value: number | null) => (value === null ? '—' : `${(value * 100).toFixed(1)}%`);

it('截圖提問：整理出的問題拿去檢索', async () => {
  const cases = JSON.parse(await readFile('eval/screenshots/cases.json', 'utf8')) as ScreenshotCase[];
  const questions = JSON.parse(await readFile('eval/questions.json', 'utf8')) as EvalQuestion[];
  const molQuestion = (molId: string, type: string) => questions.find((question) => question.molId === molId && question.type === type);

  const rows = [];
  for (const screenshotCase of cases) {
    const official = screenshotCase.molId ? molQuestion(screenshotCase.molId, 'official') : undefined;
    const colloquial = screenshotCase.molId ? molQuestion(screenshotCase.molId, 'colloquial') : undefined;
    const expected = screenshotCase.expected ?? official?.expected;
    if (!expected) throw new Error(`${screenshotCase.id}：找不到預期條號`);

    const data = await toUploadedJpeg(`eval/screenshots/${screenshotCase.id}.png`);
    await sleep(CALL_DELAY_MS);
    const { extraction, usage } = await extractScreenshotQuestion({ mediaType: 'image/jpeg', data }, '');
    const extracted = extraction.ok ? extraction.question : null;

    rows.push({
      id: screenshotCase.id,
      molId: screenshotCase.molId ?? null,
      expected,
      imageBytes: data.length,
      extracted,
      longQuestion: extracted !== null && isLongQuestion(extracted),
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      retrieved: {
        screenshot: extracted === null ? [] : await retrieveKeys(extracted),
        official: official ? await retrieveKeys(official.q) : null,
        colloquial: colloquial ? await retrieveKeys(colloquial.q) : null,
      },
      officialQuestion: official?.q ?? null,
      colloquialQuestion: colloquial?.q ?? null,
    });
  }

  const sample = (expected: readonly string[], retrieved: readonly string[]): RetrievalSample => ({ expected, retrieved });
  const scored = rows.map((row) => ({
    ...row,
    recallAt5: recallAt(sample(row.expected, row.retrieved.screenshot), 5),
    recallAt8: recallAt(sample(row.expected, row.retrieved.screenshot), 8),
    reciprocalRank: reciprocalRank(sample(row.expected, row.retrieved.screenshot)),
  }));
  const molRows = rows.filter((row) => row.retrieved.official !== null && row.retrieved.colloquial !== null);
  const summary = {
    caseCount: rows.length,
    extractedRate: rows.filter((row) => row.extracted !== null).length / rows.length,
    longQuestionRate: rows.filter((row) => row.longQuestion).length / rows.length,
    avgInputTokens: average(rows.map((row) => row.inputTokens)),
    avgOutputTokens: average(rows.map((row) => row.outputTokens)),
    avgImageKB: Math.round(rows.reduce((sum, row) => sum + row.imageBytes, 0) / rows.length / 1024),
    // 全部案例（含自擬）用截圖整理出的問題檢索
    screenshotAll: summarizeRetrieval(rows.map((row) => sample(row.expected, row.retrieved.screenshot))),
    // 只看勞動部案例，三種問法用同一組預期條號比較
    mol: {
      screenshot: summarizeRetrieval(molRows.map((row) => sample(row.expected, row.retrieved.screenshot))),
      official: summarizeRetrieval(molRows.map((row) => sample(row.expected, row.retrieved.official ?? []))),
      colloquial: summarizeRetrieval(molRows.map((row) => sample(row.expected, row.retrieved.colloquial ?? []))),
    },
  };

  const date = new Date().toISOString().slice(0, 10);
  const label = process.env.EVAL_LABEL ? `-${process.env.EVAL_LABEL.replace(/[^\w-]/g, '')}` : '';
  const file = `eval/results/${date}-screenshots${label}.json`;
  await mkdir('eval/results', { recursive: true });
  await writeFile(file, `${JSON.stringify({ date, model: SCREENSHOT_MODEL, retrieval: SETTINGS, summary, cases: scored }, null, 2)}\n`, 'utf8');

  console.table(
    (['screenshot', 'official', 'colloquial'] as const).map((key) => ({
      問法: { screenshot: '截圖整理', official: '勞動部原問法', colloquial: '口語版' }[key],
      題數: summary.mol[key].answerableCount,
      'Recall@5': percent(summary.mol[key].recallAt5),
      'Recall@8': percent(summary.mol[key].recallAt8),
      MRR: summary.mol[key].mrr?.toFixed(3),
    })),
  );
  console.log(
    `整理成功 ${percent(summary.extractedRate)}、長問題 ${percent(summary.longQuestionRate)}、平均輸入 / 輸出 token ${summary.avgInputTokens} / ${summary.avgOutputTokens}、平均圖片 ${summary.avgImageKB} KB`,
  );
  console.log(`結果已寫入 ${file}`);

  expect(rows.length).toBe(cases.length);
});

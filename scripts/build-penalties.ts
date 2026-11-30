/**
 * 產生罰則對照表 data/penalties.json（PLAN.md §8 第 8 步）。不連網、不花額度。
 *
 *   pnpm penalties
 *
 * 讀 pnpm sync 存下的原始資料（data/raw/），沒有的話用 fixtures/。pnpm sync 也會呼叫這裡的 writePenaltyIndex，法規更新後對照表會一起更新。
 */
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { format, resolveConfig } from 'prettier';
import { chunkLaw, type ArticleChunk } from '@/lib/chunk';
import { parseLawRecords } from '@/lib/law-record';
import { LAWS } from '@/lib/laws';
import { buildPenaltyIndex } from '@/lib/penalties';

export const PENALTIES_FILE = 'data/penalties.json';

/** 由切分好的條文產生對照表並寫檔（依款切分的條文只取一列）。 */
export async function writePenaltyIndex(chunks: readonly ArticleChunk[]): Promise<number> {
  const index = buildPenaltyIndex(chunks.filter((chunk) => chunk.partNo === 0));
  // 用專案的 Prettier 設定排版，產生後不用再跑 pnpm format
  const options = (await resolveConfig(PENALTIES_FILE)) ?? {};
  await writeFile(PENALTIES_FILE, await format(JSON.stringify(index), { ...options, filepath: PENALTIES_FILE }), 'utf8');
  return Object.keys(index).length;
}

async function main(): Promise<void> {
  const chunks: ArticleChunk[] = [];
  for (const law of LAWS) {
    const raw = `data/raw/openfun-moj-law-${law.code}.json`;
    const file = existsSync(raw) ? raw : `fixtures/openfun-moj-law-${law.code}.json`;
    const [record] = parseLawRecords(JSON.parse(await readFile(file, 'utf8')));
    chunks.push(...chunkLaw(record));
  }
  console.log(`已產生 ${PENALTIES_FILE}：${await writePenaltyIndex(chunks)} 條條文有對應的罰則`);
}

if (import.meta.url === `file://${process.argv[1]}`) void main();

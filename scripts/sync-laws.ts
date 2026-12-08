/**
 * 同步法規：歐噴 API → 切分 → embedding → Supabase（PLAN.md §8 第 2 步）
 *
 * 用法：
 *   pnpm sync            正式同步
 *   pnpm sync --dry-run  只列出會做什麼，不呼叫 embedding、不寫入資料庫
 *
 * 可重複執行：內容沒變的條文不重算 embedding；資料裡已經沒有的條文會被刪除。
 * 正式同步成功後會在 sync_runs 寫一筆紀錄（說明頁與頁尾的「最後核對」日期），--dry-run 不寫。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { chunkLaw } from '@/lib/chunk';
import { EMBEDDING_MODEL, embedDocuments, toPgVector } from '@/lib/embed';
import { normalizeLawName } from '@/lib/law-record';
import { LAWS } from '@/lib/laws';
import { toTaipeiDate } from '@/lib/data-version';
import { missingNextYearReminder } from '@/lib/minimum-wage';
import { MINIMUM_WAGES } from '@/lib/minimum-wage-data';
import { fetchLaw } from '@/lib/openfun';
import { createAdminClient } from '@/lib/supabase';
import { planSync, splitIntoBatches, withHash, type ExistingArticle, type HashedChunk } from '@/lib/sync-plan';
import { PENALTIES_FILE, writePenaltyIndex } from './build-penalties';

const RAW_DIR = 'data/raw';
const TABLE = 'law_articles';
/** Gemini 免費額度：embedding 每分鐘 100 次（批次中的每一條都算一次），所以每批 80 條、批與批之間等 61 秒 */
const EMBED_BATCH_SIZE = 80;
const EMBED_BATCH_DELAY_MS = 61_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`缺少環境變數 ${name}（請設定在 .env.local）`);
  return value;
}

function toRow(chunk: HashedChunk) {
  return {
    law_code: chunk.lawCode,
    law_name: chunk.lawName,
    article_no: chunk.articleNo,
    part_no: chunk.partNo,
    article_order: chunk.articleOrder,
    chapter: chunk.chapter,
    content: chunk.content,
    search_text: chunk.searchText,
    content_hash: chunk.contentHash,
    source_url: chunk.sourceUrl,
    law_modified_at: chunk.lawModifiedAt,
    updated_at: new Date().toISOString(),
  };
}

async function main(): Promise<void> {
  process.loadEnvFile('.env.local');
  const dryRun = process.argv.includes('--dry-run');
  const openfunToken = requireEnv('OPENFUN_TOKEN');
  if (!dryRun) requireEnv('GOOGLE_GENERATIVE_AI_API_KEY');
  // 最低工資是人工整理的（PLAN.md §8 第 14 步），同步時順便提醒有沒有忘了加下一年的公告
  const wageReminder = missingNextYearReminder(MINIMUM_WAGES, toTaipeiDate(new Date().toISOString()) ?? '');
  if (wageReminder) console.warn(`⚠ ${wageReminder}`);
  const supabase = createAdminClient();

  // 1. 抓資料、保留原始 JSON、切分
  await mkdir(RAW_DIR, { recursive: true });
  const chunks: HashedChunk[] = [];
  for (const law of LAWS) {
    const { record, raw } = await fetchLaw(law.code, openfunToken);
    if (normalizeLawName(record.LawName) !== law.name) {
      throw new Error(`法規名稱不符：${law.code} 預期「${law.name}」，歐噴回傳「${record.LawName}」`);
    }
    if (record.LawAbandonNote.trim() !== '') {
      throw new Error(`${law.name} 已標記廢止（${record.LawAbandonNote}），請確認是否還要收錄`);
    }
    await writeFile(`${RAW_DIR}/openfun-moj-law-${law.code}.json`, JSON.stringify(raw), 'utf8');
    const lawChunks = chunkLaw(record).map(withHash);
    const articleCount = new Set(lawChunks.map((chunk) => chunk.articleNo)).size;
    console.log(`抓取 ${law.name}（${law.code}）：${articleCount} 條、${lawChunks.length} 個 chunk，最後異動 ${lawChunks[0]?.lawModifiedAt ?? '未知'}`);
    chunks.push(...lawChunks);
  }

  // 罰則對照表跟著條文更新（不連網、不花額度，--dry-run 也會更新）
  console.log(`更新 ${PENALTIES_FILE}：${await writePenaltyIndex(chunks)} 條條文有對應的罰則`);

  // 2. 讀取資料庫現況（只讀這次同步的法規）
  const lawCodes = LAWS.map((law) => law.code);
  const { data: rows, error: selectError } = await supabase
    .from(TABLE)
    .select('law_code, article_no, part_no, law_name, article_order, chapter, content, content_hash, source_url, law_modified_at, embedding_model')
    .in('law_code', lawCodes);
  if (selectError) throw new Error(`讀取 ${TABLE} 失敗：${selectError.message}`);
  // embedding 與 embedding_model 一定一起寫入，所以用 embedding_model 判斷有沒有向量，避免把整個向量讀回來
  const existing: ExistingArticle[] = rows.map((row) => ({ ...row, has_embedding: row.embedding_model !== null }));

  // 3. 比對
  const plan = planSync(chunks, existing, EMBEDDING_MODEL);
  console.log(`比對結果：重算 embedding ${plan.toEmbed.length} 條、只更新欄位 ${plan.toUpdate.length} 條、沒變 ${plan.unchanged.length} 條、刪除 ${plan.toDelete.length} 條`);
  if (dryRun) {
    console.log('--dry-run：不呼叫 embedding、不寫入資料庫。');
    return;
  }

  // 4. 分批算 embedding，每批算完就寫入；中途失敗時，已寫入的條文下次會被略過
  const batches = splitIntoBatches(plan.toEmbed, EMBED_BATCH_SIZE);
  for (const [index, batch] of batches.entries()) {
    if (index > 0) {
      console.log(`等待 ${EMBED_BATCH_DELAY_MS / 1000} 秒，避免超過免費額度的每分鐘上限…`);
      await sleep(EMBED_BATCH_DELAY_MS);
    }
    console.log(`呼叫 ${EMBEDDING_MODEL} 計算第 ${index + 1}/${batches.length} 批（${batch.length} 條）的向量…`);
    const embeddings = await embedDocuments(batch.map((chunk) => chunk.searchText));
    const embedRows = batch.map((chunk, i) => ({
      ...toRow(chunk),
      embedding: toPgVector(embeddings[i]),
      embedding_model: EMBEDDING_MODEL,
    }));
    const { error } = await supabase.from(TABLE).upsert(embedRows, { onConflict: 'law_code,article_no,part_no' });
    if (error) throw new Error(`寫入條文失敗：${error.message}`);
  }

  if (plan.toUpdate.length > 0) {
    // 不帶 embedding 欄位，upsert 只更新給定的欄位，原本的向量會保留
    const { error } = await supabase.from(TABLE).upsert(plan.toUpdate.map(toRow), { onConflict: 'law_code,article_no,part_no' });
    if (error) throw new Error(`更新條文失敗：${error.message}`);
  }

  for (const target of plan.toDelete) {
    const { error } = await supabase.from(TABLE).delete().eq('law_code', target.law_code).eq('article_no', target.article_no).eq('part_no', target.part_no);
    if (error) throw new Error(`刪除 ${target.law_code}:${target.article_no}#${target.part_no} 失敗：${error.message}`);
  }

  // 5. 核對筆數（第 2 步完成條件）
  for (const law of LAWS) {
    const expected = chunks.filter((chunk) => chunk.lawCode === law.code).length;
    const { count, error } = await supabase.from(TABLE).select('*', { count: 'exact', head: true }).eq('law_code', law.code).not('embedding', 'is', null);
    if (error) throw new Error(`核對 ${law.name} 筆數失敗：${error.message}`);
    if (count !== expected) {
      throw new Error(`${law.name} 筆數不符：原始資料 ${expected} 個 chunk，資料庫有向量的 ${count ?? 0} 個`);
    }
    console.log(`核對 ${law.name}：${count} 個 chunk，與原始資料一致，且都有向量`);
  }

  // 6. 記錄這次同步（說明頁與頁尾的「最後核對」日期）
  const { error: runError } = await supabase.from('sync_runs').insert({
    source: 'laws',
    embedded: plan.toEmbed.length,
    updated: plan.toUpdate.length,
    unchanged: plan.unchanged.length,
    deleted: plan.toDelete.length,
  });
  if (runError) throw new Error(`寫入同步紀錄失敗：${runError.message}`);
  console.log('同步完成。');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

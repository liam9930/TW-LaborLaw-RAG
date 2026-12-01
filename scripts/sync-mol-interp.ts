/**
 * 同步勞動部函釋：勞動法令查詢系統 → 排除廢止 → embedding → Supabase mol_interpretations（PLAN.md §8 第 10 步）
 *
 *   pnpm sync:interp            正式同步（會寫資料庫、花 embedding 額度，執行前先確認）
 *   pnpm sync:interp --dry-run  只比對，不呼叫 embedding、不寫資料庫
 *   pnpm sync:interp --cached   條文與函釋清單也用 data/raw/mol-interp/ 已下載的頁面（測試用）
 *
 * 原始頁面存在 data/raw/mol-interp/（不進版控）。函釋詳細頁抓過就用快取；條文與函釋清單預設每次重抓，
 * 才拿得到新函釋與「廢」的標記。可重複執行：search_text 沒變就不重算 embedding。
 */
import { EMBEDDING_MODEL, embedDocuments, toPgVector } from '@/lib/embed';
import { planFaqSync } from '@/lib/mol-faq';
import { buildInterpRecords, INTERP_SOURCE_LAWS, type MolInterpRecord } from '@/lib/mol-interp';
import { createAdminClient } from '@/lib/supabase';
import { hashSearchText, splitIntoBatches } from '@/lib/sync-plan';
import { loadInterps } from './mol-interp-source';

const RAW_DIR = 'data/raw/mol-interp';
const TABLE = 'mol_interpretations';
const EMBED_BATCH_SIZE = 80;
const EMBED_BATCH_DELAY_MS = 61_000;
const WRITE_BATCH_SIZE = 200;
const READ_PAGE_SIZE = 1_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type HashedRecord = MolInterpRecord & { contentHash: string };

const toRow = (record: HashedRecord) => ({
  id: record.id,
  doc_no: record.docNo,
  issuer: record.issuer,
  issued_on: record.issuedOn,
  subject: record.subject,
  body: record.body,
  related_keys: record.relatedKeys,
  search_text: record.searchText,
  content_hash: record.contentHash,
  source_url: record.sourceUrl,
  updated_at: new Date().toISOString(),
});

async function main(): Promise<void> {
  process.loadEnvFile('.env.local');
  const dryRun = process.argv.includes('--dry-run');
  const supabase = createAdminClient();

  // 1. 要抓的條號：資料庫裡收錄的條文（依款切分的條文有多列，取不重複的條號）
  const articleNosByLaw: Record<string, string[]> = {};
  for (const lawName of INTERP_SOURCE_LAWS) {
    const { data, error } = await supabase.from('law_articles').select('article_no').eq('law_name', lawName).order('id');
    if (error) throw new Error(`讀取 ${lawName} 的條號失敗：${error.message}`);
    articleNosByLaw[lawName] = [...new Set(data.map((row) => row.article_no))];
  }

  // 2. 抓頁面、排除廢止
  const source = await loadInterps({ cacheDir: RAW_DIR, listMode: process.argv.includes('--cached') ? 'prefer-cache' : 'refresh', articleNosByLaw });
  const { records, excluded } = buildInterpRecords(source.interps);
  const noRelated = records.filter((record) => record.relatedKeys.length === 0).length;
  console.log(`相關函釋連結 ${source.linkCount} 筆；不重複的函釋中廢止 ${source.abolishedCount} 筆（不抓詳細頁）`);
  console.log(`放進資料庫 ${records.length} 筆（相關法條不在收錄法規的 ${noRelated} 筆），詳細頁才發現廢止或沒有內容的 ${excluded.length} 筆`);
  const hashed: HashedRecord[] = records.map((record) => ({ ...record, contentHash: hashSearchText(record.searchText) }));

  // 3. 比對資料庫
  // Supabase 一次最多回 1,000 筆，分頁讀
  const rows: { id: string; content_hash: string; embedding_model: string | null }[] = [];
  for (let from = 0; ; from += READ_PAGE_SIZE) {
    const { data, error } = await supabase
      .from(TABLE)
      .select('id, content_hash, embedding_model')
      .order('id')
      .range(from, from + READ_PAGE_SIZE - 1);
    if (error) throw new Error(`讀取 ${TABLE} 失敗：${error.message}`);
    rows.push(...data);
    if (data.length < READ_PAGE_SIZE) break;
  }
  const plan = planFaqSync(hashed, rows, EMBEDDING_MODEL);
  console.log(`比對結果：重算 embedding ${plan.toEmbed.length} 筆、只更新欄位 ${plan.toUpdate.length} 筆、刪除 ${plan.toDelete.length} 筆（含新廢止的）`);
  if (dryRun) {
    console.log('--dry-run：不呼叫 embedding、不寫入資料庫。');
    return;
  }

  // 4. 分批算 embedding 並寫入
  for (const [index, batch] of splitIntoBatches(plan.toEmbed, EMBED_BATCH_SIZE).entries()) {
    if (index > 0) await sleep(EMBED_BATCH_DELAY_MS);
    console.log(`呼叫 ${EMBEDDING_MODEL} 計算第 ${index + 1} 批（${batch.length} 筆）的向量…`);
    const embeddings = await embedDocuments(batch.map((record) => record.searchText));
    const { error } = await supabase.from(TABLE).upsert(batch.map((record, i) => ({ ...toRow(record), embedding: toPgVector(embeddings[i]), embedding_model: EMBEDDING_MODEL })));
    if (error) throw new Error(`寫入函釋失敗：${error.message}`);
  }
  for (const batch of splitIntoBatches(plan.toUpdate, WRITE_BATCH_SIZE)) {
    const { error } = await supabase.from(TABLE).upsert(batch.map(toRow));
    if (error) throw new Error(`更新函釋失敗：${error.message}`);
  }
  for (const batch of splitIntoBatches(plan.toDelete, WRITE_BATCH_SIZE)) {
    const { error } = await supabase.from(TABLE).delete().in('id', batch);
    if (error) throw new Error(`刪除函釋失敗：${error.message}`);
  }

  // 5. 核對筆數
  const { count: total, error } = await supabase.from(TABLE).select('*', { count: 'exact', head: true }).not('embedding', 'is', null);
  if (error) throw new Error(`核對筆數失敗：${error.message}`);
  if (total !== records.length) throw new Error(`筆數不符：應有 ${records.length} 筆，資料庫有向量的 ${total ?? 0} 筆`);
  console.log(`核對：${total} 筆，與放進資料庫的筆數一致，且都有向量。同步完成。`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

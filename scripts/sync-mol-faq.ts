/**
 * 同步勞動部常見問答：勞動部網站 → 排除整頁專區 → embedding → Supabase mol_faqs（PLAN.md §8 第 9 步；2026-12-31 起 held-out 也放進去）
 *
 *   pnpm sync:faq            正式同步（會寫資料庫、花 embedding 額度，執行前先確認）
 *   pnpm sync:faq --dry-run  只比對，不呼叫 embedding、不寫資料庫
 *   pnpm sync:faq --cached   用 data/raw/mol-faq/ 已下載的頁面，不重新抓（測試用）
 *   pnpm sync:faq --allow-delete  允許刪除資料庫裡、網站上已經沒有的問答（先到勞動部網站確認真的下架）
 *
 * 列表頁要湊滿「共 N 筆」才繼續（scripts/mol-faq-source.ts），漏抓時直接停下，不會把漏抓的題目當成下架。
 *
 * 原始頁面存在 data/raw/mol-faq/（不進版控）。可重複執行：search_text 沒變就不重算 embedding。
 */
import { EMBEDDING_MODEL, embedDocuments, toPgVector } from '@/lib/embed';
import { buildFaqRecords, isHeldOut, planFaqSync, type MolFaqRecord } from '@/lib/mol-faq';
import { createAdminClient } from '@/lib/supabase';
import { hashSearchText, splitIntoBatches } from '@/lib/sync-plan';
import { createPageLoader, loadFaqEntries } from './mol-faq-source';

const RAW_DIR = 'data/raw/mol-faq';
const TABLE = 'mol_faqs';
const EMBED_BATCH_SIZE = 80;
const EMBED_BATCH_DELAY_MS = 61_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type HashedRecord = MolFaqRecord & { contentHash: string };

const toRow = (record: HashedRecord) => ({
  id: record.id,
  category: record.category,
  subcategory: record.subcategory,
  question: record.question,
  answer: record.answer,
  search_text: record.searchText,
  content_hash: record.contentHash,
  source_url: record.sourceUrl,
  mol_updated_at: record.molUpdatedAt,
  updated_at: new Date().toISOString(),
});

async function main(): Promise<void> {
  process.loadEnvFile('.env.local');
  const dryRun = process.argv.includes('--dry-run');
  const supabase = createAdminClient();

  // 1. 抓頁面、排除整頁專區與沒有答案的頁面
  const entries = await loadFaqEntries(createPageLoader(RAW_DIR, process.argv.includes('--cached') ? 'prefer-cache' : 'refresh'));
  const { records, excluded } = buildFaqRecords(entries);
  const count = (reason: string) => excluded.filter((item) => item.reason === reason).length;
  console.log(
    `勞動部問答 ${entries.length} 題：放進資料庫 ${records.length} 題（含 held-out 那組 ${records.filter((record) => isHeldOut(record.id)).length} 題），整頁專區 ${count('omnibus')} 頁、沒有答案 ${count('empty')} 題`,
  );
  const hashed: HashedRecord[] = records.map((record) => ({ ...record, contentHash: hashSearchText(record.searchText) }));

  // 2. 比對資料庫
  const { data: rows, error: selectError } = await supabase.from(TABLE).select('id, content_hash, embedding_model');
  if (selectError) throw new Error(`讀取 ${TABLE} 失敗：${selectError.message}`);
  const plan = planFaqSync(hashed, rows, EMBEDDING_MODEL);
  console.log(`比對結果：重算 embedding ${plan.toEmbed.length} 題、只更新欄位 ${plan.toUpdate.length} 題、刪除 ${plan.toDelete.length} 題`);
  if (plan.toDelete.length > 0) console.log(`要刪除的問答：${plan.toDelete.join('、')}`);
  if (dryRun) {
    console.log('--dry-run：不呼叫 embedding、不寫入資料庫。');
    return;
  }
  // 刪除要人工確認（2026-12-31：列表漏抓時曾把還在網站上的問答刪掉）：先到勞動部網站確認真的下架，再加 --allow-delete
  if (plan.toDelete.length > 0 && !process.argv.includes('--allow-delete')) {
    throw new Error('有問答要刪除：先打開上面的編號確認勞動部真的下架了，再加 --allow-delete 重跑。這次沒有寫入資料庫。');
  }

  // 3. 分批算 embedding 並寫入
  for (const [index, batch] of splitIntoBatches(plan.toEmbed, EMBED_BATCH_SIZE).entries()) {
    if (index > 0) await sleep(EMBED_BATCH_DELAY_MS);
    console.log(`呼叫 ${EMBEDDING_MODEL} 計算第 ${index + 1} 批（${batch.length} 題）的向量…`);
    const embeddings = await embedDocuments(batch.map((record) => record.searchText));
    const { error } = await supabase.from(TABLE).upsert(batch.map((record, i) => ({ ...toRow(record), embedding: toPgVector(embeddings[i]), embedding_model: EMBEDDING_MODEL })));
    if (error) throw new Error(`寫入問答失敗：${error.message}`);
  }
  if (plan.toUpdate.length > 0) {
    const { error } = await supabase.from(TABLE).upsert(plan.toUpdate.map(toRow));
    if (error) throw new Error(`更新問答失敗：${error.message}`);
  }
  if (plan.toDelete.length > 0) {
    const { error } = await supabase.from(TABLE).delete().in('id', plan.toDelete);
    if (error) throw new Error(`刪除問答失敗：${error.message}`);
  }

  // 4. 核對筆數
  const { count: total, error } = await supabase.from(TABLE).select('*', { count: 'exact', head: true }).not('embedding', 'is', null);
  if (error) throw new Error(`核對筆數失敗：${error.message}`);
  if (total !== records.length) throw new Error(`筆數不符：應有 ${records.length} 題，資料庫有向量的 ${total ?? 0} 題`);
  console.log(`核對：${total} 題，與放進資料庫的題數一致，且都有向量。同步完成。`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

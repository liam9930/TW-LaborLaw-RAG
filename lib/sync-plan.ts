import { createHash } from 'node:crypto';
import type { ArticleChunk } from '@/lib/chunk';

/** 資料庫裡現有的一列（同步比對用的欄位）。 */
export interface ExistingArticle {
  law_code: string;
  article_no: string;
  part_no: number;
  law_name: string;
  article_order: number;
  chapter: string | null;
  content: string;
  content_hash: string;
  source_url: string;
  law_modified_at: string | null;
  embedding_model: string | null;
  has_embedding: boolean;
}

export interface HashedChunk extends ArticleChunk {
  contentHash: string;
}

export interface SyncPlan {
  /** 新條文，或內容 / 模型變了、還沒有向量：要重算 embedding */
  toEmbed: HashedChunk[];
  /** 向量不用重算，但其他欄位（順序、章節、連結、日期）變了 */
  toUpdate: HashedChunk[];
  /** 完全沒變 */
  unchanged: HashedChunk[];
  /** 資料庫有、但這次資料裡已經沒有的條文（例如修法刪除，或改成依款切分後原本整條的那一列） */
  toDelete: Pick<ExistingArticle, 'law_code' | 'article_no' | 'part_no'>[];
}

/** search_text 的 SHA-256；embedding 是用 search_text 算的，所以以它判斷要不要重算。 */
export function hashSearchText(searchText: string): string {
  return createHash('sha256').update(searchText, 'utf8').digest('hex');
}

export function withHash(chunk: ArticleChunk): HashedChunk {
  return { ...chunk, contentHash: hashSearchText(chunk.searchText) };
}

/** 把陣列切成每批最多 size 個。 */
export function splitIntoBatches<T>(items: readonly T[], size: number): T[][] {
  if (!Number.isInteger(size) || size <= 0) {
    throw new Error(`批次大小必須是正整數，收到 ${size}`);
  }
  const batches: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    batches.push(items.slice(start, start + size));
  }
  return batches;
}

function keyOf(lawCode: string, articleNo: string, partNo: number): string {
  return `${lawCode}:${articleNo}#${partNo}`;
}

function metadataChanged(chunk: HashedChunk, row: ExistingArticle): boolean {
  return (
    chunk.lawName !== row.law_name ||
    chunk.articleOrder !== row.article_order ||
    chunk.chapter !== row.chapter ||
    chunk.content !== row.content ||
    chunk.sourceUrl !== row.source_url ||
    chunk.lawModifiedAt !== row.law_modified_at
  );
}

/**
 * 比對這次切出的條文與資料庫現況，決定每一條要做什麼。
 * `existing` 只能包含這次同步的法規，否則其他法規的條文會被列入刪除。
 */
export function planSync(chunks: readonly HashedChunk[], existing: readonly ExistingArticle[], embeddingModel: string): SyncPlan {
  const existingByKey = new Map(existing.map((row) => [keyOf(row.law_code, row.article_no, row.part_no), row]));
  const chunkKeys = new Set<string>();
  const plan: SyncPlan = { toEmbed: [], toUpdate: [], unchanged: [], toDelete: [] };

  for (const chunk of chunks) {
    const key = keyOf(chunk.lawCode, chunk.articleNo, chunk.partNo);
    if (chunkKeys.has(key)) {
      throw new Error(`條號重複：${key}`);
    }
    chunkKeys.add(key);

    const row = existingByKey.get(key);
    if (!row || !row.has_embedding || row.content_hash !== chunk.contentHash || row.embedding_model !== embeddingModel) {
      plan.toEmbed.push(chunk);
    } else if (metadataChanged(chunk, row)) {
      plan.toUpdate.push(chunk);
    } else {
      plan.unchanged.push(chunk);
    }
  }

  for (const row of existing) {
    if (!chunkKeys.has(keyOf(row.law_code, row.article_no, row.part_no))) {
      plan.toDelete.push({ law_code: row.law_code, article_no: row.article_no, part_no: row.part_no });
    }
  }

  return plan;
}

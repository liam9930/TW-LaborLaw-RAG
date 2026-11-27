import { google, type GoogleEmbeddingModelOptions } from '@ai-sdk/google';
import { embedMany } from 'ai';

/** 目前使用的 embedding 模型（PLAN.md §9）。改這裡會讓同步腳本重算全部向量。 */
export const EMBEDDING_MODEL = 'gemini-embedding-2';

/** 向量維度，必須與資料表 `law_articles.embedding` 的 vector(1536) 一致。 */
export const EMBEDDING_DIMENSIONS = 1536;

/**
 * 為條文產生向量（同步時使用）。
 * 金鑰從環境變數 GOOGLE_GENERATIVE_AI_API_KEY 讀取。
 */
export async function embedDocuments(texts: readonly string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  const { embeddings } = await embedMany({
    model: google.embedding(EMBEDDING_MODEL),
    values: [...texts],
    // 免費額度有速率限制，分批時一次只送一個請求
    maxParallelCalls: 1,
    providerOptions: {
      google: {
        outputDimensionality: EMBEDDING_DIMENSIONS,
        taskType: 'RETRIEVAL_DOCUMENT',
      } satisfies GoogleEmbeddingModelOptions,
    },
  });

  if (embeddings.length !== texts.length) {
    throw new Error(`embedding 數量不符：送出 ${texts.length} 筆，收到 ${embeddings.length} 筆`);
  }
  for (const embedding of embeddings) {
    if (embedding.length !== EMBEDDING_DIMENSIONS) {
      throw new Error(`embedding 維度不符：預期 ${EMBEDDING_DIMENSIONS}，收到 ${embedding.length}`);
    }
  }
  return embeddings;
}

/** pgvector 透過 PostgREST 寫入時使用的文字格式，例如 "[0.1,0.2]"。 */
export function toPgVector(embedding: readonly number[]): string {
  return `[${embedding.join(',')}]`;
}

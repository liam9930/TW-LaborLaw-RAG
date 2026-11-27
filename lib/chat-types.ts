import type { UIMessage } from 'ai';

/**
 * 這一輪檢索到、實際送進 prompt（或直接回覆）的條文。
 * 引用卡片與引用檢查只能用這份資料，不讓 LLM 產生（CLAUDE.md RAG 硬規則）。
 */
export interface RetrievedArticle {
  lawName: string;
  lawCode: string;
  articleNo: string;
  chapter: string | null;
  content: string;
  sourceUrl: string;
  /** 向量相似度；條號直查時為 null */
  similarity: number | null;
}

/** 前後端共用的訊息型別：檢索結果透過 data-articles part 送到前端。 */
export type ChatUIMessage = UIMessage<never, { articles: { articles: RetrievedArticle[] } }>;

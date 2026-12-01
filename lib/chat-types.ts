import type { UIMessage } from 'ai';
import type { OfficialLink } from '@/lib/official-links';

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

/**
 * 這一輪檢索到、送進 prompt 的勞動部常見問答（PLAN.md §8 第 9 步）。label 是這一輪的代號（A、B…），
 * 回答用「（勞動部問答 A）」標註，引用檢查與問答卡片都依代號對應。
 */
export interface RetrievedFaq {
  label: string;
  id: string;
  subcategory: string | null;
  question: string;
  answer: string;
  /** 勞動部原頁面，必須是 https://www.mol.gov.tw/ 開頭（資料庫有 check constraint） */
  sourceUrl: string;
  updated: string | null;
  similarity: number;
}

/** 前後端共用的訊息型別：檢索結果與勞動部連結透過 data-articles part 送到前端。 */
export interface ArticlesData {
  articles: RetrievedArticle[];
  /** 條號鍵（例如「勞工請假規則:9-1」）→ 勞動部說明連結，來自 data/official-links.json */
  officialLinks: Record<string, OfficialLink[]>;
  /** 這一輪送進 prompt 的勞動部問答；沒有時為空陣列或未提供（舊訊息） */
  faqs?: RetrievedFaq[];
  /** 是否在回答下方顯示固定的「下一步」區塊（只有 LLM 回答才顯示；條號直查、查不到、熱門問題不顯示） */
  showNextSteps?: boolean;
}

export type ChatUIMessage = UIMessage<never, { articles: ArticlesData }>;

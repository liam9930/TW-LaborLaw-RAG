import type { RetrievedArticle, RetrievedFaq, RetrievedInterp } from '@/lib/chat-types';
import { citationName, findLaw } from '@/lib/laws';
import { SITE_NAME, SITE_URL } from '@/lib/site';

/**
 * 「複製回答」的文字（2026-12-03）：問題、回答本文，加上依據清單與出處聲明，方便貼到聊天軟體或文件。
 * 依據只列回答有引用、通過引用檢查的來源（和卡片同一份），連結只來自檢索結果，不來自 LLM。
 */
export interface CopyInput {
  question: string;
  text: string;
  articles: readonly RetrievedArticle[];
  faqs: readonly RetrievedFaq[];
  interps: readonly RetrievedInterp[];
}

const articleName = (article: RetrievedArticle) => {
  const law = findLaw(article.lawName);
  return `${law ? citationName(law) : article.lawName}第 ${article.articleNo} 條`;
};

export function formatAnswerForCopy({ question, text, articles, faqs, interps }: CopyInput): string {
  const sources = [
    ...articles.map((article) => `- ${articleName(article)}：${article.sourceUrl}`),
    ...faqs.map((faq) => `- 勞動部問答 ${faq.label}「${faq.question}」：${faq.sourceUrl}`),
    ...interps.map((interp) => `- 勞動部函釋 ${interp.label}「${interp.subject}」（${interp.docNo}）：${interp.sourceUrl}`),
  ];
  const parts = [`問：${question.trim()}`, text.trim()];
  if (sources.length > 0) parts.push(`依據：\n${sources.join('\n')}`);
  parts.push(`以上整理自${SITE_NAME}（${SITE_URL}），依台灣現行法條本文、勞動部常見問答與部分勞動部函釋，非法律意見。`);
  return parts.join('\n\n');
}

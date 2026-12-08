import { arrangeCards } from '@/lib/cards';
import type { RetrievedArticle, RetrievedFaq, RetrievedInterp, WageNotice } from '@/lib/chat-types';
import { findCitations, type Citation } from '@/lib/citations';
import { articleKey } from '@/lib/article-ref';
import { findFaqCitations, type FaqCitation } from '@/lib/faq';
import { findInterpCitations, type InterpCitation } from '@/lib/interp';
import { findWageCitations, type WageCitation } from '@/lib/minimum-wage';

export interface AnswerSources {
  citations: Citation[];
  faqCitations: FaqCitation[];
  interpCitations: InterpCitation[];
  wageCitations: WageCitation[];
  /** 回答引用、且通過引用檢查的條文，依第一次被引用的順序 */
  cited: RetrievedArticle[];
  /** 檢索到、但回答沒有引用的條文 */
  others: RetrievedArticle[];
  citedFaqs: RetrievedFaq[];
  citedInterps: RetrievedInterp[];
  citedWages: WageNotice[];
  /** 通過引用檢查的來源數（條文 + 問答 + 函釋 + 最低工資公告） */
  verifiedCount: number;
}

/**
 * 一則回答的引用整理：條號、問答代號、函釋代號、公告代號都只和這一輪的來源比對（PLAN.md RAG 硬規則），
 * 卡片只來自通過檢查的來源。對話區（Chat）與熱門問題靜態頁共用。
 */
export function analyzeAnswer(
  text: string,
  articles: readonly RetrievedArticle[],
  faqs: readonly RetrievedFaq[],
  interps: readonly RetrievedInterp[],
  wages: readonly WageNotice[] = [],
): AnswerSources {
  const faqCitations = findFaqCitations(text, new Set(faqs.map((faq) => faq.label)));
  const citedFaqLabels = new Set(faqCitations.filter((citation) => citation.verified).map((citation) => citation.label));
  const citedFaqs = faqs.filter((faq) => citedFaqLabels.has(faq.label));
  const interpCitations = findInterpCitations(text, new Set(interps.map((interp) => interp.label)));
  const citedInterpLabels = new Set(interpCitations.filter((citation) => citation.verified).map((citation) => citation.label));
  const citedInterps = interps.filter((interp) => citedInterpLabels.has(interp.label));
  const wageCitations = findWageCitations(text, new Set(wages.map((wage) => wage.label)));
  const citedWageLabels = new Set(wageCitations.filter((citation) => citation.verified).map((citation) => citation.label));
  const citedWages = wages.filter((wage) => citedWageLabels.has(wage.label));
  const citations = findCitations(text, new Set(articles.map((article) => articleKey(article.lawName, article.articleNo))));
  const { cited, others } = arrangeCards(articles, citations);
  return {
    citations,
    faqCitations,
    interpCitations,
    wageCitations,
    cited,
    others,
    citedFaqs,
    citedInterps,
    citedWages,
    verifiedCount: cited.length + citedFaqs.length + citedInterps.length + citedWages.length,
  };
}

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { analyzeAnswer } from '@/lib/answer-sources';
import { articleKey } from '@/lib/article-ref';
import { linksForKeys } from '@/lib/official-links';
import { OFFICIAL_LINKS } from '@/lib/official-links-data';
import { findPopularBySlug, popularDescription, POPULAR_QUESTIONS, popularSlug } from '@/lib/popular';
import { POPULAR_ANSWERS } from '@/lib/popular-data';
import { SHARED_OPEN_GRAPH, SITE_NAME } from '@/lib/site';
import { AnswerText } from '../../components/AnswerText';
import { CitationCard } from '../../components/CitationCard';
import { FaqCard } from '../../components/FaqCard';
import { InterpCard } from '../../components/InterpCard';
import { WageCard } from '../../components/WageCard';
import { MagpieMark } from '../../components/Magpie';

/**
 * 熱門問題靜態頁（PLAN.md §8 第 13 步）：內容只來自 data/popular-answers.json（預先產生的回答與當時的檢索結果），
 * 不呼叫 LLM；回答一樣經過引用檢查，卡片只來自當時的來源。build 時產生全部題目，未知代稱回 404。
 */
export function generateStaticParams() {
  return POPULAR_QUESTIONS.map((question) => ({ slug: popularSlug(question) ?? '' })).filter(({ slug }) => slug !== '');
}

export async function generateMetadata({ params }: PageProps<'/q/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const popular = findPopularBySlug(POPULAR_ANSWERS, slug);
  if (!popular) return {};
  const description = popularDescription(popular.answer);
  const path = `/q/${slug}`;
  const image = { url: `/og/q/${slug}.png`, width: 2400, height: 1260, alt: `${SITE_NAME}：${popular.question}` };
  return {
    title: popular.question,
    description,
    alternates: { canonical: path },
    openGraph: { ...SHARED_OPEN_GRAPH, type: 'article', url: path, title: `${popular.question}｜${SITE_NAME}`, description, images: [image] },
    twitter: { card: 'summary_large_image', images: [image] },
  };
}

/** gemini-3.8-flash → Gemini 3.8 Flash */
const modelName = (model: string) =>
  model
    .split('-')
    .map((part) => (part === 'gemini' ? 'Gemini' : part === 'flash' ? 'Flash' : part === 'lite' ? 'Lite' : part))
    .join(' ')
    .replace('Flash Lite', 'Flash-Lite');

const generatedDate = (iso: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date(iso));

export default async function PopularQuestionPage({ params }: PageProps<'/q/[slug]'>) {
  const { slug } = await params;
  const popular = findPopularBySlug(POPULAR_ANSWERS, slug);
  if (!popular) notFound();

  const messageId = `q-${slug}`;
  const { articles, faqs, interps, wages } = popular;
  const { citations, faqCitations, interpCitations, wageCitations, cited, others: otherArticles, citedFaqs, citedInterps, citedWages } = analyzeAnswer(popular.answer, articles, faqs, interps, wages);
  const officialLinks = linksForKeys(
    OFFICIAL_LINKS,
    articles.map((article) => articleKey(article.lawName, article.articleNo)),
  );
  const otherQuestions = POPULAR_QUESTIONS.filter((question) => question !== popular.question);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 pt-8 sm:pt-12">
      <p className="text-sm text-muted">
        <Link href="/" className="hover:text-primary-strong">
          首頁
        </Link>
        <span aria-hidden="true"> ／ </span>熱門問題
      </p>
      <h1 className="text-2xl leading-snug font-black text-primary-strong sm:text-3xl sm:text-foreground">{popular.question}</h1>

      <article className="flex items-start gap-2 sm:gap-3">
        <span className="mt-1 shrink-0 rounded-full bg-surface p-1 ring-1 ring-line">
          <MagpieMark size={28} detailed={false} className="size-6 sm:size-7" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-4 rounded-2xl rounded-tl-sm border border-line bg-surface px-4 py-4 sm:px-5">
          <AnswerText
            messageId={messageId}
            text={popular.answer}
            citations={citations}
            faqCitations={faqCitations}
            interpCitations={interpCitations}
            wageCitations={wageCitations}
            articles={articles}
            faqs={faqs}
            interps={interps}
            wages={wages}
          />
          {cited.length > 0 && (
            <section aria-label="引用條文" className="flex flex-col gap-2">
              <h2 className="text-sm font-bold text-muted">引用條文</h2>
              {cited.map((article) => (
                <CitationCard
                  key={articleKey(article.lawName, article.articleNo)}
                  messageId={messageId}
                  article={article}
                  officialLinks={officialLinks[articleKey(article.lawName, article.articleNo)] ?? []}
                />
              ))}
            </section>
          )}
          {citedFaqs.length > 0 && (
            <section aria-label="勞動部問答" className="flex flex-col gap-2">
              <h2 className="text-sm font-bold text-muted">勞動部問答（勞動部說明，不是法律條文）</h2>
              {citedFaqs.map((faq) => (
                <FaqCard key={faq.label} messageId={messageId} faq={faq} />
              ))}
            </section>
          )}
          {citedInterps.length > 0 && (
            <section aria-label="勞動部函釋" className="flex flex-col gap-2">
              <h2 className="text-sm font-bold text-muted">勞動部函釋（行政解釋，不是法律條文）</h2>
              {citedInterps.map((interp) => (
                <InterpCard key={interp.label} messageId={messageId} interp={interp} />
              ))}
            </section>
          )}
          {citedWages.length > 0 && (
            <section aria-label="勞動部最低工資公告" className="flex flex-col gap-2">
              <h2 className="text-sm font-bold text-muted">勞動部最低工資公告（公告金額，不是法律條文）</h2>
              {citedWages.map((wage) => (
                <WageCard key={wage.label} messageId={messageId} wage={wage} />
              ))}
            </section>
          )}
          {otherArticles.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-muted">其他檢索到、但回答沒有引用的條文（{otherArticles.length} 條）</summary>
              <div className="mt-2 flex flex-col gap-2">
                {otherArticles.map((article) => (
                  <CitationCard
                    key={articleKey(article.lawName, article.articleNo)}
                    messageId={messageId}
                    article={article}
                    officialLinks={officialLinks[articleKey(article.lawName, article.articleNo)] ?? []}
                  />
                ))}
              </div>
            </details>
          )}
        </div>
      </article>

      <p className="text-sm leading-6 text-muted">
        這個回答由 AI{popular.model ? `（${modelName(popular.model)}）` : ''}於 {generatedDate(popular.generatedAt)}{' '}
        根據上面的條文預先產生，法規修正後會重新產生。請以卡片中的條文原文為準；個案問題請洽勞動部 1955 專線或各縣市勞工局。
        {wages.length > 0 && ` 最低工資的金額與「現在生效」是依產生當天（${generatedDate(popular.generatedAt)}）的勞動部公告，最新金額請以勞動部頁面為準。`}
      </p>

      <Link href="/" className="inline-flex min-h-11 items-center justify-center self-start rounded-xl bg-primary px-5 font-bold text-on-primary">
        問小鵲其他問題
      </Link>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-bold text-muted">其他熱門問題</h2>
        <ul className="flex flex-wrap gap-2">
          {otherQuestions.map((question) => (
            <li key={question}>
              <Link
                href={`/q/${popularSlug(question)}`}
                className="inline-flex min-h-10 items-center rounded-full border border-line bg-surface px-4 text-sm hover:border-primary hover:text-primary-strong"
              >
                {question}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

'use client';

import { useChat } from '@ai-sdk/react';
import { useRef, useState, type FormEvent } from 'react';
import { articleKey } from '@/lib/article-ref';
import { arrangeCards } from '@/lib/cards';
import type { ArticlesData, ChatUIMessage } from '@/lib/chat-types';
import { MAX_QUESTION_LENGTH } from '@/lib/chat-request';
import { findCitations } from '@/lib/citations';
import { findFaqCitations } from '@/lib/faq';
import { findInterpCitations } from '@/lib/interp';
import { splitQuestions } from '@/lib/question-split';
import { AnswerText } from './AnswerText';
import { CitationCard } from './CitationCard';
import { FaqCard } from './FaqCard';
import { InterpCard } from './InterpCard';
import { NextSteps } from './NextSteps';
import { QuestionPicker } from './QuestionPicker';
import { ScreenshotUpload } from './ScreenshotUpload';

function messageText(message: ChatUIMessage): string {
  return message.parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('');
}

function messageArticles(message: ChatUIMessage): ArticlesData {
  return message.parts.find((part) => part.type === 'data-articles')?.data ?? { articles: [], officialLinks: {} };
}

/** 一則回答：本文（條號標籤經過引用檢查）+ 引用卡片。 */
function AssistantMessage({ message }: { message: ChatUIMessage }) {
  const text = messageText(message);
  const { articles, officialLinks, showNextSteps, faqs = [], interps = [] } = messageArticles(message);
  const faqCitations = findFaqCitations(text, new Set(faqs.map((faq) => faq.label)));
  const citedFaqLabels = new Set(faqCitations.filter((citation) => citation.verified).map((citation) => citation.label));
  const citedFaqs = faqs.filter((faq) => citedFaqLabels.has(faq.label));
  const interpCitations = findInterpCitations(text, new Set(interps.map((interp) => interp.label)));
  const citedInterpLabels = new Set(interpCitations.filter((citation) => citation.verified).map((citation) => citation.label));
  const citedInterps = interps.filter((interp) => citedInterpLabels.has(interp.label));
  const citations = findCitations(text, new Set(articles.map((article) => articleKey(article.lawName, article.articleNo))));
  const { cited, others } = arrangeCards(articles, citations);
  const card = (article: (typeof articles)[number]) => (
    <CitationCard key={articleKey(article.lawName, article.articleNo)} messageId={message.id} article={article} officialLinks={officialLinks[articleKey(article.lawName, article.articleNo)] ?? []} />
  );

  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-zinc-200 px-4 py-3 dark:border-zinc-800">
      <AnswerText messageId={message.id} text={text} citations={citations} faqCitations={faqCitations} interpCitations={interpCitations} articles={articles} />
      {cited.length > 0 && (
        <section aria-label="引用條文" className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-zinc-500 dark:text-zinc-400">引用條文</h2>
          {cited.map(card)}
        </section>
      )}
      {citedFaqs.length > 0 && (
        <section aria-label="勞動部問答" className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-zinc-500 dark:text-zinc-400">勞動部問答（勞動部說明，不是法律條文）</h2>
          {citedFaqs.map((faq) => (
            <FaqCard key={faq.label} messageId={message.id} faq={faq} />
          ))}
        </section>
      )}
      {citedInterps.length > 0 && (
        <section aria-label="勞動部函釋" className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-zinc-500 dark:text-zinc-400">勞動部函釋（行政解釋，不是法律條文）</h2>
          {citedInterps.map((interp) => (
            <InterpCard key={interp.label} messageId={message.id} interp={interp} />
          ))}
        </section>
      )}
      {showNextSteps && <NextSteps />}
      {others.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-zinc-500 dark:text-zinc-400">其他檢索到、但回答沒有引用的條文（{others.length} 條）</summary>
          <div className="mt-2 flex flex-col gap-2">{others.map(card)}</div>
        </details>
      )}
    </li>
  );
}

/** 輸入框 + 對話區。熱門問題清單由 Server Component 傳入，還沒有對話時顯示成按鈕。 */
export function Chat({ popularQuestions }: { popularQuestions: readonly string[] }) {
  const [input, setInput] = useState('');
  /** 偵測到好幾個問題時，等使用者選題（原本的文字與拆出的問題） */
  const [picker, setPicker] = useState<{ original: string; questions: string[] } | null>(null);
  /** 選題後還沒問的問題，顯示在輸入框上方，可以接著問 */
  const [pending, setPending] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const { messages, sendMessage, status, error } = useChat<ChatUIMessage>();
  const busy = status === 'submitted' || status === 'streaming';

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = input.trim();
    if (question === '' || busy) return;
    const questions = splitQuestions(question);
    if (questions.length > 0) {
      setPicker({ original: question, questions });
      return;
    }
    ask(question);
    setInput('');
  }

  function ask(question: string) {
    if (busy) return;
    void sendMessage({ text: question });
  }

  /** 把選到的問題放進輸入框，讓使用者修改後再送出 */
  function fillInput(question: string) {
    setInput(question);
    inputRef.current?.focus();
  }

  return (
    <section className="flex flex-1 flex-col gap-6">
      {messages.length === 0 && popularQuestions.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-zinc-500 dark:text-zinc-400">熱門問題</h2>
          <ul className="flex flex-wrap gap-2">
            {popularQuestions.map((question) => (
              <li key={question}>
                <button type="button" onClick={() => ask(question)} className="rounded-full border border-zinc-300 px-3 py-1 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900">
                  {question}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ol className="flex flex-col gap-6" aria-live="polite">
        {messages.map((message) => {
          if (message.role === 'user') {
            return (
              <li key={message.id} className="self-end rounded-2xl bg-zinc-900 px-4 py-2 whitespace-pre-wrap text-white dark:bg-zinc-100 dark:text-zinc-900">
                {messageText(message)}
              </li>
            );
          }
          return <AssistantMessage key={message.id} message={message} />;
        })}
        {status === 'submitted' && <li className="text-sm text-zinc-500">查詢條文中…</li>}
      </ol>

      {/* 被 Vercel Firewall 的每 IP 請求上限擋下時也會走到這裡（HTTP 429） */}
      {error && <p className="text-sm text-red-600 dark:text-red-400">系統暫時無法回答，可能是短時間內提問太多次，請稍後再試。</p>}

      <form onSubmit={handleSubmit} className="sticky bottom-0 flex flex-col gap-1 bg-background py-4">
        {pending.length > 0 && (
          <div className="flex flex-col gap-1">
            <p className="text-xs text-zinc-500">還沒問的問題（按一下放進輸入框）：</p>
            <ul className="flex flex-wrap gap-2">
              {pending.map((question) => (
                <li key={question}>
                  <button
                    type="button"
                    onClick={() => {
                      fillInput(question);
                      setPending(pending.filter((item) => item !== question));
                    }}
                    className="rounded-full border border-zinc-300 px-3 py-1 text-left text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                  >
                    {question}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="relative flex gap-2">
          {picker && (
            <QuestionPicker
              questions={picker.questions}
              onPick={(question) => {
                setPending(picker.questions.filter((item) => item !== question));
                setPicker(null);
                fillInput(question);
              }}
              onAskAll={() => {
                if (busy) return;
                ask(picker.original);
                setPicker(null);
                setPending([]);
                setInput('');
              }}
              onCancel={() => {
                setPicker(null);
                inputRef.current?.focus();
              }}
            />
          )}
          <label htmlFor="question" className="sr-only">
            輸入問題
          </label>
          <input
            ref={inputRef}
            id="question"
            value={input}
            onChange={(event) => {
              setInput(event.currentTarget.value);
              setPicker(null);
            }}
            maxLength={MAX_QUESTION_LENGTH}
            placeholder="例如：老闆要我加班可以拒絕嗎？或輸入「勞基法第 42 條」"
            className="min-w-0 flex-1 rounded-xl border border-zinc-300 px-4 py-2 dark:border-zinc-700 dark:bg-zinc-900"
          />
          <ScreenshotUpload
            note={input}
            disabled={busy}
            onConfirm={(question) => {
              ask(question);
              setInput('');
            }}
          />
          <button type="submit" disabled={busy || input.trim() === ''} className="rounded-xl bg-zinc-900 px-4 py-2 text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">
            送出
          </button>
        </div>
        <p className="text-xs text-zinc-500">也可以按「截圖」上傳對話或公告的截圖，輸入框的文字會當作補充說明；上傳前請先遮住姓名、電話等個人資料。</p>
      </form>
    </section>
  );
}

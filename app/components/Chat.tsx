'use client';

import { useChat } from '@ai-sdk/react';
import { useState, type FormEvent } from 'react';
import type { ChatUIMessage, RetrievedArticle } from '@/lib/chat-types';
import { MAX_QUESTION_LENGTH } from '@/lib/chat-request';
import { AnswerText } from './AnswerText';

function messageText(message: ChatUIMessage): string {
  return message.parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('');
}

function messageArticles(message: ChatUIMessage): RetrievedArticle[] {
  return message.parts.find((part) => part.type === 'data-articles')?.data.articles ?? [];
}

/** 輸入框 + 對話區（第 3 步的最簡版本；引用卡片在第 5 步）。 */
export function Chat() {
  const [input, setInput] = useState('');
  const { messages, sendMessage, status, error } = useChat<ChatUIMessage>();
  const busy = status === 'submitted' || status === 'streaming';

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = input.trim();
    if (question === '' || busy) return;
    void sendMessage({ text: question });
    setInput('');
  }

  return (
    <section className="flex flex-1 flex-col gap-6">
      <ol className="flex flex-col gap-6" aria-live="polite">
        {messages.map((message) => {
          const text = messageText(message);
          if (message.role === 'user') {
            return (
              <li key={message.id} className="self-end rounded-2xl bg-zinc-900 px-4 py-2 whitespace-pre-wrap text-white dark:bg-zinc-100 dark:text-zinc-900">
                {text}
              </li>
            );
          }
          const articles = messageArticles(message);
          return (
            <li key={message.id} className="flex flex-col gap-3 rounded-2xl border border-zinc-200 px-4 py-3 dark:border-zinc-800">
              <AnswerText text={text} articles={articles} />
              {articles.length > 0 && (
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  參考條文：
                  {articles.map((article) => `${article.lawName}第 ${article.articleNo} 條`).join('、')}
                </p>
              )}
            </li>
          );
        })}
        {status === 'submitted' && <li className="text-sm text-zinc-500">查詢條文中…</li>}
      </ol>

      {error && <p className="text-sm text-red-600 dark:text-red-400">系統暫時無法回答，請稍後再試。</p>}

      <form onSubmit={handleSubmit} className="sticky bottom-0 flex gap-2 bg-background py-4">
        <label htmlFor="question" className="sr-only">
          輸入問題
        </label>
        <input
          id="question"
          value={input}
          onChange={(event) => setInput(event.currentTarget.value)}
          maxLength={MAX_QUESTION_LENGTH}
          placeholder="例如：老闆要我加班可以拒絕嗎？或輸入「勞基法第 42 條」"
          className="flex-1 rounded-xl border border-zinc-300 px-4 py-2 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <button type="submit" disabled={busy || input.trim() === ''} className="rounded-xl bg-zinc-900 px-4 py-2 text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">
          送出
        </button>
      </form>
    </section>
  );
}

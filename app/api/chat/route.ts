import { createUIMessageStream, createUIMessageStreamResponse, streamText, toUIMessageStream } from 'ai';
import type { ChatUIMessage } from '@/lib/chat-types';
import { extractHistory, extractQuestion } from '@/lib/chat-request';
import { articleKey } from '@/lib/article-ref';
import { CHAT_MODEL, chatModelSettings } from '@/lib/llm';
import { linksForKeys } from '@/lib/official-links';
import { OFFICIAL_LINKS } from '@/lib/official-links-data';
import { findPopularAnswer } from '@/lib/popular';
import { POPULAR_ANSWERS } from '@/lib/popular-data';
import { planAnswer, type AnswerPlan } from '@/lib/rag';
import { logChatUsage, usageFields } from '@/lib/usage-log';

/** 問答 API：檢索條文 → 串流回答（PLAN.md §5.3）。 */
export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '請求格式不符：不是 JSON' }, { status: 400 });
  }
  const parsed = extractQuestion(body);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });

  const startedAt = Date.now();
  const stream = createUIMessageStream<ChatUIMessage>({
    execute: async ({ writer }) => {
      writer.write({ type: 'start' });
      const history = extractHistory(body);
      const previousQuestion = history.findLast((message) => message.role === 'user')?.content;
      // 熱門問題（對話的第一題）直接用預先產生的回答，不呼叫 LLM（PLAN.md §5.4）
      const popular = history.length === 0 ? findPopularAnswer(POPULAR_ANSWERS, parsed.question) : undefined;
      const plan: AnswerPlan = popular ? { kind: 'direct', reason: 'popular', articles: popular.articles, reply: popular.answer } : await planAnswer(parsed.question, { previousQuestion });

      // 引用卡片、引用檢查與勞動部連結只用檢索結果和人工對照表，先送到前端（不讓 LLM 產生）
      const officialLinks = linksForKeys(
        OFFICIAL_LINKS,
        plan.articles.map((article) => articleKey(article.lawName, article.articleNo)),
      );
      writer.write({
        type: 'data-articles',
        id: 'articles',
        data: {
          articles: plan.articles,
          officialLinks,
          showNextSteps: plan.kind === 'llm',
          faqs: plan.kind === 'llm' ? plan.faqs : (popular?.faqs ?? []),
          interps: plan.kind === 'llm' ? plan.interps : (popular?.interps ?? []),
        },
      });

      if (plan.kind === 'direct') {
        // 條號直查或查不到：不呼叫 LLM
        writer.write({ type: 'text-start', id: 'reply' });
        writer.write({ type: 'text-delta', id: 'reply', delta: plan.reply });
        writer.write({ type: 'text-end', id: 'reply' });
        writer.write({ type: 'finish', finishReason: 'stop' });
        logChatUsage({ kind: 'direct', reason: plan.reason, articleCount: plan.articles.length, durationMs: Date.now() - startedAt });
        return;
      }

      const model = CHAT_MODEL;
      const result = streamText({
        ...chatModelSettings(model),
        system: plan.system,
        // 最近 3 輪的對話只當上下文；條文只放這一輪檢索到的（PLAN.md §5.4）
        messages: [...history, { role: 'user', content: plan.prompt }],
        onEnd: ({ totalUsage, finishReason }) => {
          logChatUsage({ kind: 'llm', model, articleCount: plan.articles.length, ...usageFields(totalUsage), finishReason, durationMs: Date.now() - startedAt });
        },
      });
      writer.merge(toUIMessageStream({ stream: result.stream, sendStart: false, sendReasoning: false }));
    },
    onError: (error) => {
      console.error('chat 失敗：', error instanceof Error ? error.message : error);
      return '系統暫時無法回答，請稍後再試。';
    },
  });

  return createUIMessageStreamResponse({ stream });
}

import { createUIMessageStream, createUIMessageStreamResponse, streamText, toUIMessageStream, type UIMessageStreamWriter } from 'ai';
import type { ChatUIMessage } from '@/lib/chat-types';
import { extractHistory, extractQuestion } from '@/lib/chat-request';
import { articleKey } from '@/lib/article-ref';
import { ANSWER_CACHE_MIN_SIMILARITY, answerCacheKey, BUDGET_EXCEEDED_REPLY, clientIp, isSpendingCapError, rateLimitReply, shouldUseAnswerCache, SPENDING_CAP_REPLY } from '@/lib/cost-guard';
import { checkRateLimit, findCachedAnswer, reserveLlmCall, saveCachedAnswer } from '@/lib/cost-guard-db';
import { CHAT_MODEL, chatModelSettings } from '@/lib/llm';
import { linksForKeys } from '@/lib/official-links';
import { OFFICIAL_LINKS } from '@/lib/official-links-data';
import { toTaipeiDate } from '@/lib/data-version';
import { getDataVersion } from '@/lib/data-version-db';
import { selectWageNotices } from '@/lib/minimum-wage';
import { MINIMUM_WAGES } from '@/lib/minimum-wage-data';
import { findPopularAnswer, isPopularCurrent } from '@/lib/popular';
import { POPULAR_ANSWERS } from '@/lib/popular-data';
import { NOT_FOUND_PHRASE } from '@/lib/prompt';
import { planAnswer, type AnswerPlan } from '@/lib/rag';
import { createStageTimer } from '@/lib/stage-timer';
import { peekBeforeText } from '@/lib/stream-peek';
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

  const timer = createStageTimer();
  const ip = clientIp(request.headers);
  const stream = createUIMessageStream<ChatUIMessage>({
    execute: async ({ writer }) => {
      writer.write({ type: 'start' });
      const history = extractHistory(body);
      const previousQuestion = history.findLast((message) => message.role === 'user')?.content;
      // 熱門問題（對話的第一題）直接用預先產生的回答，不呼叫 LLM（PLAN.md §5.4）
      // 帶最低工資公告的熱門問題，公告和今天的不同（過了生效日、加了新公告）時改成即時回答（PLAN.md §8 第 14 步）
      const storedPopular = history.length === 0 ? findPopularAnswer(POPULAR_ANSWERS, parsed.question) : undefined;
      const today = toTaipeiDate(new Date().toISOString()) ?? new Date().toISOString().slice(0, 10);
      const popular = storedPopular && isPopularCurrent(storedPopular, selectWageNotices(MINIMUM_WAGES, today)) ? storedPopular : undefined;

      // 依 IP 限流（熱門問題不花額度，不算次數）
      if (!popular) {
        const limit = await checkRateLimit(ip, 'chat');
        if (limit !== 'ok') {
          writeDirectReply(writer, rateLimitReply(limit));
          logChatUsage({ kind: 'direct', reason: `rate-limit-${limit}`, articleCount: 0, durationMs: timer.elapsed(), stagesMs: timer.stages() });
          return;
        }
        timer.mark('rateLimit');
      }

      // 對話第一題問到勞動部常見問答時直接顯示原文（PLAN.md §8 第 16 步）；追問常省略主詞，不判斷
      const directFaq = history.length === 0 ? { lawModified: loadLawModified } : undefined;
      let plan: AnswerPlan = popular
        ? { kind: 'direct', reason: 'popular', articles: popular.articles, reply: popular.answer }
        : await planAnswer(parsed.question, { previousQuestion, timer, directFaq });

      // 回答快取：檢索結果完全相同、問題向量夠接近時直接用舊回答（PLAN.md §5.4）
      const cacheKey = plan.kind === 'llm' && shouldUseAnswerCache(parsed.question, history.length) ? answerCacheKey({ model: CHAT_MODEL, ...plan }) : null;
      let cachedReply: string | null = null;
      if (plan.kind === 'llm' && cacheKey) {
        const cached = await findCachedAnswer(plan.embedding, cacheKey, ANSWER_CACHE_MIN_SIMILARITY);
        if (cached) {
          cachedReply = cached.answer;
          console.info(JSON.stringify({ event: 'answer_cache_hit', similarity: cached.similarity }));
        }
        timer.mark('cache');
      }

      // 全站當天的 LLM 額度用完：只顯示檢索到的卡片，不呼叫 LLM
      if (plan.kind === 'llm' && cachedReply === null) {
        const reserved = await reserveLlmCall();
        timer.mark('budget');
        if (!reserved) {
          plan = { kind: 'direct', reason: 'budget', articles: plan.articles, reply: BUDGET_EXCEEDED_REPLY, faqs: plan.faqs, interps: plan.interps, wages: plan.wages };
        }
      }

      // 引用卡片、引用檢查與勞動部連結只用檢索結果和人工對照表（最低工資公告來自 data/minimum-wage.json），先送到前端（不讓 LLM 產生）
      const officialLinks = linksForKeys(
        OFFICIAL_LINKS,
        plan.articles.map((article) => articleKey(article.lawName, article.articleNo)),
      );
      const articlesData = {
        articles: plan.articles,
        officialLinks,
        showNextSteps: plan.kind === 'llm',
        faqDirect: plan.kind === 'direct' && plan.reason === 'faq-direct',
        faqs: plan.kind === 'llm' ? plan.faqs : (plan.faqs ?? popular?.faqs ?? []),
        interps: plan.kind === 'llm' ? plan.interps : (plan.interps ?? popular?.interps ?? []),
        wages: plan.kind === 'llm' ? plan.wages : (plan.wages ?? popular?.wages ?? []),
      };
      writer.write({ type: 'data-articles', id: 'articles', data: articlesData });

      if (plan.kind === 'direct') {
        // 條號直查、查不到、當天額度用完、直接顯示勞動部問答原文：不呼叫 LLM
        writeDirectReply(writer, plan.reply);
        logChatUsage({ kind: 'direct', reason: plan.reason, articleCount: plan.articles.length, durationMs: timer.elapsed(), stagesMs: timer.stages() });
        return;
      }

      if (cachedReply !== null) {
        writeDirectReply(writer, cachedReply);
        logChatUsage({ kind: 'direct', reason: 'cache', articleCount: plan.articles.length, durationMs: timer.elapsed(), stagesMs: timer.stages() });
        return;
      }

      const model = CHAT_MODEL;
      const embedding = plan.embedding;
      let firstTokenMs: number | undefined;
      const result = streamText({
        ...chatModelSettings(model),
        // 使用者按停止（或關掉頁面）時中斷產生，不再花 token；中斷的回答 finishReason 不是 stop，不會寫進快取
        abortSignal: request.signal,
        system: plan.system,
        // 最近 3 輪的對話只當上下文；條文只放這一輪檢索到的（PLAN.md §5.4）
        messages: [...history, { role: 'user', content: plan.prompt }],
        onChunk: ({ chunk }) => {
          if (firstTokenMs === undefined && chunk.type === 'text-delta') firstTokenMs = timer.elapsed();
        },
        onEnd: async ({ totalUsage, finishReason, text }) => {
          logChatUsage({ kind: 'llm', model, articleCount: plan.articles.length, ...usageFields(totalUsage), finishReason, durationMs: timer.elapsed(), stagesMs: timer.stages(), firstTokenMs });
          // 完整回答才寫進快取；含「查不到」的回答不快取，避免把不完整的回答一直重複給別人
          if (cacheKey && finishReason === 'stop' && text.trim() !== '' && !text.includes(NOT_FOUND_PHRASE)) {
            await saveCachedAnswer(embedding, cacheKey, text, model);
          }
        },
        onAbort: () => {
          logChatUsage({ kind: 'llm', model, articleCount: plan.articles.length, finishReason: 'abort', durationMs: timer.elapsed(), stagesMs: timer.stages(), firstTokenMs });
        },
      });
      // 還沒出字就碰到 Gemini 每月花費上限：和每日額度用完一樣，改成只顯示條文卡片與說明，不顯示錯誤與重試（重試也不會成功）
      const { errorBeforeText, stream: answerStream } = await peekBeforeText(result.stream);
      if (errorBeforeText !== null && isSpendingCapError(errorBeforeText)) {
        await answerStream.cancel();
        // 同一個 id 的 data part 會覆蓋前一個：關掉「下一步建議」
        writer.write({ type: 'data-articles', id: 'articles', data: { ...articlesData, showNextSteps: false } });
        writeDirectReply(writer, SPENDING_CAP_REPLY);
        console.error('chat 失敗：Gemini 已達花費上限，改成只顯示條文');
        logChatUsage({ kind: 'direct', reason: 'spending-cap', articleCount: plan.articles.length, durationMs: timer.elapsed(), stagesMs: timer.stages() });
        return;
      }
      writer.merge(toUIMessageStream({ stream: answerStream, sendStart: false, sendReasoning: false }));
    },
    onError: (error) => {
      console.error('chat 失敗：', error instanceof Error ? error.message : error);
      return '系統暫時無法回答，請稍後再試。';
    },
  });

  return createUIMessageStreamResponse({ stream });
}

/** 各法規的最後修正日期（「法規已修正」提醒用）；讀取失敗時是空的，回覆就不加提醒（開頭仍寫「條文以下方的現行條文為準」）。 */
async function loadLawModified(): Promise<ReadonlyMap<string, string | null>> {
  const version = await getDataVersion();
  return new Map((version?.laws ?? []).map((law) => [law.name, law.modifiedAt]));
}

/** 不經過 LLM 的回覆（條號直查、查不到、限流、額度用完、快取）一次寫完。 */
function writeDirectReply(writer: UIMessageStreamWriter<ChatUIMessage>, reply: string): void {
  writer.write({ type: 'text-start', id: 'reply' });
  writer.write({ type: 'text-delta', id: 'reply', delta: reply });
  writer.write({ type: 'text-end', id: 'reply' });
  writer.write({ type: 'finish', finishReason: 'stop' });
}

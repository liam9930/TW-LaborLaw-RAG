import { clientIp, rateLimitReply } from '@/lib/cost-guard';
import { checkRateLimit, reserveLlmCall } from '@/lib/cost-guard-db';
import { SCREENSHOT_MODEL } from '@/lib/llm';
import { parseScreenshotRequest } from '@/lib/screenshot';
import { extractScreenshotQuestion } from '@/lib/screenshot-extract';
import { logChatUsage, usageFields } from '@/lib/usage-log';

/**
 * 截圖整理成文字問題（PLAN.md §8 第 7 步，兩段式的第一段）。這裡不回答法律問題；
 * 使用者確認文字後，才照原本的流程送到 /api/chat。圖片只在記憶體裡處理，不存檔、不寫進 log。
 */
export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '請求格式不符：不是 JSON' }, { status: 400 });
  }
  const parsed = parseScreenshotRequest(body);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });

  // 依 IP 限流、全站每日 LLM 額度（PLAN.md §5.4）
  const limit = await checkRateLimit(clientIp(request.headers), 'screenshot');
  if (limit !== 'ok') return Response.json({ error: rateLimitReply(limit) }, { status: 429 });
  if (!(await reserveLlmCall())) return Response.json({ error: '今天的截圖整理額度已經用完（臺灣時間每天 0 點重設），請直接用文字輸入問題。' }, { status: 429 });

  const startedAt = Date.now();
  try {
    const { extraction, usage, finishReason } = await extractScreenshotQuestion(parsed.image, parsed.note);
    logChatUsage({
      kind: 'screenshot',
      reason: extraction.ok ? 'extracted' : 'no-question',
      model: SCREENSHOT_MODEL,
      articleCount: 0,
      ...usageFields(usage),
      finishReason,
      durationMs: Date.now() - startedAt,
    });
    return Response.json(extraction.ok ? { question: extraction.question } : { reply: extraction.reply });
  } catch (error) {
    console.error('screenshot 失敗：', error instanceof Error ? error.message : error);
    return Response.json({ error: '系統暫時無法讀取截圖，請稍後再試。' }, { status: 502 });
  }
}

import { generateText } from 'ai';
import { chatModelSettings, SCREENSHOT_MODEL } from '@/lib/llm';
import { buildScreenshotPrompt, normalizeExtraction, parseScreenshotRequest, SCREENSHOT_SYSTEM_PROMPT } from '@/lib/screenshot';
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

  const startedAt = Date.now();
  try {
    const result = await generateText({
      ...chatModelSettings(SCREENSHOT_MODEL),
      system: SCREENSHOT_SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: buildScreenshotPrompt(parsed.note) },
            // 只傳位元組，不傳網址，伺服器不會去下載任何外部檔案
            { type: 'file', mediaType: parsed.image.mediaType, data: parsed.image.data },
          ],
        },
      ],
    });
    const extraction = normalizeExtraction(result.text);
    logChatUsage({
      kind: 'screenshot',
      reason: extraction.ok ? 'extracted' : 'no-question',
      model: SCREENSHOT_MODEL,
      articleCount: 0,
      ...usageFields(result.totalUsage),
      finishReason: result.finishReason,
      durationMs: Date.now() - startedAt,
    });
    return Response.json(extraction.ok ? { question: extraction.question } : { reply: extraction.reply });
  } catch (error) {
    console.error('screenshot 失敗：', error instanceof Error ? error.message : error);
    return Response.json({ error: '系統暫時無法讀取截圖，請稍後再試。' }, { status: 502 });
  }
}

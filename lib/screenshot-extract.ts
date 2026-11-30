import { generateText, type FinishReason, type LanguageModelUsage } from 'ai';
import { chatModelSettings, SCREENSHOT_MODEL } from '@/lib/llm';
import { buildScreenshotPrompt, normalizeExtraction, SCREENSHOT_SYSTEM_PROMPT, type ExtractionResult, type ScreenshotImage } from '@/lib/screenshot';

export interface ScreenshotExtraction {
  extraction: ExtractionResult;
  usage: LanguageModelUsage;
  finishReason: FinishReason;
}

/** 截圖整理成文字問題（server 端，呼叫 Gemini）。/api/screenshot 與截圖評測共用。 */
export async function extractScreenshotQuestion(image: ScreenshotImage, note: string): Promise<ScreenshotExtraction> {
  const result = await generateText({
    ...chatModelSettings(SCREENSHOT_MODEL),
    system: SCREENSHOT_SYSTEM_PROMPT,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: buildScreenshotPrompt(note) },
          // 只傳位元組，不傳網址，伺服器不會去下載任何外部檔案
          { type: 'file', mediaType: image.mediaType, data: image.data },
        ],
      },
    ],
  });
  return { extraction: normalizeExtraction(result.text), usage: result.totalUsage, finishReason: result.finishReason };
}

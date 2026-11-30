import { describe, expect, it } from 'vitest';
import { MAX_QUESTION_LENGTH } from '@/lib/chat-request';
import { buildScreenshotPrompt, fitWithin, MAX_NOTE_LENGTH, MAX_SCREENSHOT_BYTES, NO_QUESTION_MARKER, NO_QUESTION_REPLY, normalizeExtraction, parseScreenshotRequest } from '@/lib/screenshot';

const toDataUrl = (mediaType: string, bytes: readonly number[]) => `data:${mediaType};base64,${btoa(String.fromCharCode(...bytes))}`;

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0];
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10];
const WEBP = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];

describe('parseScreenshotRequest', () => {
  it('接受 PNG、JPG、WebP，並解碼成位元組', () => {
    for (const [mediaType, bytes] of [
      ['image/png', PNG],
      ['image/jpeg', JPEG],
      ['image/webp', WEBP],
    ] as const) {
      const result = parseScreenshotRequest({ image: toDataUrl(mediaType, bytes) });
      expect(result).toEqual({ ok: true, image: { mediaType, data: new Uint8Array(bytes) }, note: '' });
    }
  });

  it('補充文字去掉前後空白', () => {
    const result = parseScreenshotRequest({ image: toDataUrl('image/png', PNG), note: '  這是主管傳的  ' });
    expect(result.ok && result.note).toBe('這是主管傳的');
  });

  it('缺少截圖或不是 data URL 時拒絕', () => {
    expect(parseScreenshotRequest({}).ok).toBe(false);
    expect(parseScreenshotRequest(null).ok).toBe(false);
    expect(parseScreenshotRequest({ image: 'https://example.com/a.png' }).ok).toBe(false);
  });

  it('不收其他格式（例如 GIF、SVG）', () => {
    expect(parseScreenshotRequest({ image: toDataUrl('image/gif', [0x47, 0x49, 0x46, 0x38]) }).ok).toBe(false);
    expect(parseScreenshotRequest({ image: `data:image/svg+xml;base64,${btoa('<svg/>')}` }).ok).toBe(false);
  });

  it('宣告的格式和檔頭不一致時拒絕', () => {
    expect(parseScreenshotRequest({ image: toDataUrl('image/png', JPEG) }).ok).toBe(false);
    expect(parseScreenshotRequest({ image: toDataUrl('image/png', [1, 2, 3, 4]) }).ok).toBe(false);
  });

  it('太大的圖片不解碼直接拒絕', () => {
    const base64 = 'A'.repeat(Math.ceil((MAX_SCREENSHOT_BYTES * 4) / 3) + 4);
    const result = parseScreenshotRequest({ image: `data:image/png;base64,${base64}` });
    expect(result).toEqual({ ok: false, error: '截圖太大了，請裁切後再上傳' });
  });

  it('補充文字不是字串或太長時拒絕', () => {
    expect(parseScreenshotRequest({ image: toDataUrl('image/png', PNG), note: 1 }).ok).toBe(false);
    expect(parseScreenshotRequest({ image: toDataUrl('image/png', PNG), note: '字'.repeat(MAX_NOTE_LENGTH + 1) }).ok).toBe(false);
  });
});

describe('fitWithin', () => {
  it('長邊超過上限時等比例縮小', () => {
    expect(fitWithin(1170, 2532, 2048)).toEqual({ width: 946, height: 2048 });
    expect(fitWithin(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500 });
  });

  it('不放大小圖', () => {
    expect(fitWithin(800, 600, 2048)).toEqual({ width: 800, height: 600 });
  });
});

describe('buildScreenshotPrompt', () => {
  it('有補充文字時附上', () => {
    expect(buildScreenshotPrompt('')).toBe('請整理這張截圖。');
    expect(buildScreenshotPrompt('我是兼職')).toContain('我是兼職');
  });
});

describe('normalizeExtraction', () => {
  it('去掉引號、Markdown 與換行', () => {
    expect(normalizeExtraction('「主管說我請太多病假，\n要影響考績，這樣合法嗎？」')).toEqual({ ok: true, question: '主管說我請太多病假，要影響考績，這樣合法嗎？' });
    expect(normalizeExtraction('```\n公司要我連上 14 天班，這樣合法嗎？\n```')).toEqual({ ok: true, question: '公司要我連上 14 天班，這樣合法嗎？' });
  });

  it('看不出問題或沒有輸出時回固定訊息', () => {
    expect(normalizeExtraction(NO_QUESTION_MARKER)).toEqual({ ok: false, reply: NO_QUESTION_REPLY });
    expect(normalizeExtraction(`  ${NO_QUESTION_MARKER}\n`)).toEqual({ ok: false, reply: NO_QUESTION_REPLY });
    expect(normalizeExtraction('')).toEqual({ ok: false, reply: NO_QUESTION_REPLY });
  });

  it('超過提問長度上限時截斷', () => {
    const result = normalizeExtraction('字'.repeat(MAX_QUESTION_LENGTH + 50));
    expect(result.ok && result.question.length).toBe(MAX_QUESTION_LENGTH);
  });
});

/**
 * 截圖評測的模擬截圖（PLAN.md §8 第 7 步）。情境取自勞動部常見問答，內容是自擬的對話或公告，不含真實個資。
 * 這裡只有純函式：讀案例、把案例畫成 SVG；轉成 PNG 在 eval/tools/render-screenshots.ts。
 */

export interface ChatMessage {
  /** 發言人，「我」畫在右邊 */
  from: string;
  text: string;
}

interface CaseBase {
  id: string;
  /** 勞動部常見問答的編號；預期條號與基準問題都從 eval/questions.json 的這一題取 */
  molId?: string;
  /** 自擬案例的預期條號 */
  expected?: string[];
}

export type ScreenshotCase = CaseBase & ({ kind: 'chat'; messages: ChatMessage[] } | { kind: 'notice'; title: string; lines: string[] });

const escapeXml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const charUnits = (char: string) => (/[\x20-\x7e]/.test(char) ? 0.55 : 1);

/** 文字寬度（中文一個字一格，英數算半格）。 */
export function textUnits(text: string): number {
  return [...text].reduce((sum, char) => sum + charUnits(char), 0);
}

/** 依寬度換行。 */
export function wrapText(text: string, maxUnits: number): string[] {
  const lines: string[] = [];
  let line = '';
  let units = 0;
  for (const char of text) {
    const width = charUnits(char);
    if (units + width > maxUnits && line !== '') {
      lines.push(line);
      line = '';
      units = 0;
    }
    line += char;
    units += width;
  }
  if (line !== '') lines.push(line);
  return lines;
}

const WIDTH = 720;
const FONT = 'PingFang TC, Noto Sans CJK TC, Heiti TC, sans-serif';
const FONT_SIZE = 26;
const LINE_HEIGHT = 38;

function chatSvg(messages: readonly ChatMessage[]): string {
  const parts: string[] = [];
  let y = 30;
  for (const message of messages) {
    const mine = message.from === '我';
    const lines = wrapText(message.text, 16);
    const bubbleWidth = Math.ceil(Math.max(...lines.map(textUnits)) * FONT_SIZE) + 36;
    const bubbleHeight = lines.length * LINE_HEIGHT + 22;
    const x = mine ? WIDTH - 30 - bubbleWidth : 30;
    parts.push(`<text x="${mine ? WIDTH - 34 : 34}" y="${y + 18}" font-size="18" fill="#555" text-anchor="${mine ? 'end' : 'start'}">${escapeXml(message.from)}</text>`);
    parts.push(`<rect x="${x}" y="${y + 28}" width="${bubbleWidth}" height="${bubbleHeight}" rx="18" fill="${mine ? '#8de06b' : '#ffffff'}"/>`);
    lines.forEach((line, index) => parts.push(`<text x="${x + 18}" y="${y + 28 + 40 + index * LINE_HEIGHT}" font-size="${FONT_SIZE}" fill="#111">${escapeXml(line)}</text>`));
    y += 28 + bubbleHeight + 26;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${y + 20}" font-family="${FONT}"><rect width="100%" height="100%" fill="#8ca8c8"/>${parts.join('')}</svg>`;
}

function noticeSvg(title: string, lines: readonly string[]): string {
  const body = lines.flatMap((line) => wrapText(line, 24));
  const height = 150 + body.length * LINE_HEIGHT + 60;
  const text = body.map((line, index) => `<text x="60" y="${170 + index * LINE_HEIGHT}" font-size="${FONT_SIZE}" fill="#222">${escapeXml(line)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" font-family="${FONT}"><rect width="100%" height="100%" fill="#f4f1ea"/><rect x="30" y="30" width="${WIDTH - 60}" height="${height - 60}" fill="#ffffff" stroke="#ccc"/><text x="${WIDTH / 2}" y="100" font-size="34" font-weight="bold" text-anchor="middle" fill="#111">${escapeXml(title)}</text><line x1="60" y1="125" x2="${WIDTH - 60}" y2="125" stroke="#999"/>${text}</svg>`;
}

/** 把案例畫成 SVG：聊天對話（像通訊軟體）或公告。 */
export function caseToSvg(screenshotCase: ScreenshotCase): string {
  return screenshotCase.kind === 'chat' ? chatSvg(screenshotCase.messages) : noticeSvg(screenshotCase.title, screenshotCase.lines);
}

/**
 * 把 eval/screenshots/cases.json 的案例畫成 PNG（eval/screenshots/<id>.png），給 pnpm eval screenshots 用。
 *
 *   pnpm eval:screenshots
 *
 * 字型用系統的中文字型（macOS 的 PingFang TC），在不同電腦產生的圖片可能略有差異；產生後的 PNG 進版控。
 */
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { caseToSvg, type ScreenshotCase } from './screenshot-cases';

async function main(): Promise<void> {
  const cases = JSON.parse(await readFile('eval/screenshots/cases.json', 'utf8')) as ScreenshotCase[];
  for (const screenshotCase of cases) {
    await sharp(Buffer.from(caseToSvg(screenshotCase)))
      .png()
      .toFile(`eval/screenshots/${screenshotCase.id}.png`);
  }
  console.log(`已產生 ${cases.length} 張模擬截圖到 eval/screenshots/`);
}

void main();

import { fitWithin } from '@/lib/screenshot';

/** 瀏覽器端縮圖：長邊縮到 MAX_SCREENSHOT_SIDE 以內、轉成 JPEG data URL，減少上傳大小與 token。 */
export async function compressScreenshot(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('瀏覽器不支援 canvas');
    // PNG 的透明背景轉 JPEG 會變黑，先鋪白底
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    bitmap.close();
  }
}

/**
 * 從熱門問題移除的題目代稱（2026-12-08，PLAN.md §8 第 14 步）：舊的 /q/<slug> 網址在 next.config.ts 轉到首頁，避免已分享的連結變 404。
 * next.config.ts 會 import 這個檔案，所以這裡不能 import 其他模組（設定檔載入時解析不了 `@/` 路徑別名）。
 */
export const RETIRED_POPULAR_SLUGS: readonly string[] = ['overtime-pay', 'layoff-notice', 'severance-pay'];

# 小鵲 Design System

這份文件是網站視覺與互動的**唯一依據**（single source of truth）。之後任何設計相關的需求（新頁面、新元件、改配色、改小鵲）都先讀這份，照這裡的 token 與元件規格做；做了這裡沒寫的決定，就在同一個 PR 更新這份文件。

- 內容整理自 2026-12-02 `main` 的 `3bccc24`（含手機版 B 方案首屏、標籤預覽與卡片連動、首屏收成標語）。品牌決定的來龍去脈在 PLAN.md §8 第 11 步，這裡只寫「現在的規則」。
- token 的實際定義在 [app/globals.css](../app/globals.css)，這份文件和它不一致時，先確認哪個是對的，再把兩邊改成一致。
- 第 12 節列出目前程式裡**還沒照規則**的地方，以及建議的整理方式（還沒做，要先跟使用者確認）。

> 給 Nuxt 背景的讀者：這裡的「token」就像 Nuxt UI 的 `app.config.ts` 裡的 `ui.colors`，或在 `assets/css/main.css` 用 CSS 變數定義的主題色。Tailwind 4 沒有 `tailwind.config.js`，改用 CSS 裡的 `@theme inline { --color-primary: … }`，寫好之後就能直接用 `bg-primary`、`text-primary` 這類 class。

---

## 1. 設計原則

1. **給員工、主管、人資用的條文查詢工具**：語氣中立、專業，不是「員工對抗老闆」的工具，也不是可愛 App。
2. **條文是主角，小鵲是帶路的服務員**：小鵲負責「狀態」（待機、找資料、送來條文、查不到），內容區（回答文字、卡片、頁尾聲明）不放小鵲。
3. **顏色有意義才用**：藍色是品牌與可操作的東西；嘴紅只代表「已驗證的條號」；其他資料來源各有一個顏色。不為了好看加新顏色。
4. **動畫放在使用者正在看的地方**，而且永遠可以關（`prefers-reduced-motion`）。
5. **手機優先能用**：640px 以下要完整可用。3D 小鵲這類加分效果手機也有，但要做到看不到就停、待機降幀，裝置不適合時退回 SVG。

---

## 2. 色彩

### 2.1 語意 token（UI 一律用這些）

定義在 `app/globals.css` 的 `:root`（淺色）與 `@media (prefers-color-scheme: dark)`（深色），再由 `@theme inline` 變成 Tailwind class。**元件裡不要寫 hex，也不要用 Tailwind 內建色票（`blue-600` 之類）表示品牌色。**

| Tailwind class 名稱 | CSS 變數           | 淺色             | 深色      | 用途                                                                               |
| ------------------- | ------------------ | ---------------- | --------- | ---------------------------------------------------------------------------------- |
| `background`        | `--background`     | `#F4F6F9` 晨灰   | `#0F141C` | 頁面底色、卡片內的條文卡底色、輸入列底色                                           |
| `surface`           | `--surface`        | `#FFFFFF`        | `#161D28` | 浮在背景上的面：回答泡泡、輸入框、頁首（桌機）、頁尾、對話框、膠囊按鈕             |
| `foreground`        | `--foreground`     | `#1A1D24` 墨黑   | `#E8ECF2` | 主要文字。內文次要層級用 `text-foreground/85`                                      |
| `muted`             | `--muted`          | `#4A5263`        | `#A5AFBF` | 說明文字、區塊小標、輔助按鈕文字；placeholder 用 `placeholder:text-muted/70`       |
| `line`              | `--line`           | `#DCE2EB`        | `#2A3445` | 邊框、分隔線、`ring-line`                                                          |
| `primary`           | `--primary`        | `#2E63B8` 藍鵲藍 | `#7FA6E3` | 主要按鈕底色、focus 邊框、hover 邊框、狀態圓點、打字游標、尾羽分隔線               |
| `primary-strong`    | `--primary-strong` | `#1E3F78` 夜藍   | `#A9C4EE` | 連結與次要按鈕文字、手機首屏標題、使用者泡泡底色                                   |
| `primary-tint`      | `--primary-tint`   | `#E3ECF8`        | `#18243A` | 手機版頁首與首頁首屏（含收起後的標語列）的淡藍底；滑過卡片時標出回答裡引用它的句子 |
| `on-primary`        | `--on-primary`     | `#FFFFFF`        | `#0F141C` | 放在 `primary`／`primary-strong` 上的文字                                          |
| `cite`              | `--cite-bg`        | `#FBE9E5`        | `#4A1E17` | 已驗證條號標籤底色                                                                 |
| `cite-hover`        | `--cite-bg-hover`  | `#F6D5CD`        | `#5E271E` | 條號標籤 hover                                                                     |
| `cite-fg`           | `--cite-fg`        | `#A82E1C`        | `#F6B4A8` | 條號標籤文字                                                                       |

使用規則：

- **嘴紅系（`cite*`）只用在條號標籤**。不要拿來當錯誤色或強調色。
- **`primary-tint` 只用在兩個地方**：手機首屏（頁首＋首頁 hero＋收起後的標語列連成一片），以及回答裡被標出的句子（`.cite-sentence-lit`）。桌機頁首是 `surface` 白底加下框線。不要拿來當一般卡片或區塊底色。
- 文字顏色只用 `foreground`、`foreground/85`、`muted`、`primary-strong`、`on-primary`、`cite-fg`，加上 2.3 節的資料來源色。`primary`（較淺的藍）不當小字文字色。
- 深色模式跟著系統（`prefers-color-scheme`），目前沒有手動切換。新增 token 一定要同時給淺色與深色的值。

### 2.2 品牌色（只給小鵲與 Logo 用）

小鵲的 SVG（`app/components/Magpie.tsx`）與 3D 模型（`app/components/hero-scene.ts`）用固定色，深色模式也不變：

| 名稱            | Hex       | 用在                           |
| --------------- | --------- | ------------------------------ |
| 藍鵲藍 BLUE     | `#2E63B8` | 身體、尾巴（= 淺色 `primary`） |
| 亮藍 BLUE_LIGHT | `#4A7CCB` | 身體亮面                       |
| 翼藍 WING       | `#244F98` | 翅膀                           |
| 腹灰藍 BELLY    | `#A9BEDD` | 腹部                           |
| 墨黑 INK        | `#1A1D24` | 頭（= 淺色 `foreground`）      |
| 嘴紅 BEAK       | `#D8402B` | 嘴、腳                         |
| 眼黃 EYE        | `#F2C230` | **只用在小鵲眼睛**             |
| 白              | `#FFFFFF` | 尾羽白斑、眼白                 |
| 樹枝灰          | `#D5DBE5` | 樹枝、飛走後留下的空樹枝       |
| 虛線灰          | `#9AA6B8` | 查不到姿勢的空卡片外框         |

這組顏色目前在 `Magpie.tsx`、`hero-scene.ts`、`HeroMagpie.tsx` 各寫一份，改色時三個檔案要一起改（整理建議見第 12 節）。

### 2.3 資料來源語意色

回答裡會引用四種資料，加上「無法驗證」，各有固定顏色，標籤與卡片用同一色系，讓使用者一眼分得出「法律條文」和「勞動部說明」：

| 類型                 | 色系               | 標籤（回答內文）                                                                                              | 卡片                                                                                      |
| -------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 法律條文（已驗證）   | 嘴紅 `cite` token  | `rounded-md bg-cite px-1.5 font-medium text-cite-fg hover:bg-cite-hover`                                      | `rounded-xl bg-background p-4`（中性，條文本身最重要）                                    |
| 勞動部常見問答       | Tailwind `sky`     | `rounded bg-sky-100 px-1 text-sky-900`（深色 `sky-900/40`、`sky-100`）                                        | `border-sky-200 bg-sky-50/50`（深色 `border-sky-900 bg-sky-950/20`），連結 `text-sky-700` |
| 勞動部函釋           | Tailwind `violet`  | 同上，換成 `violet`                                                                                           | 同上，換成 `violet`                                                                       |
| 勞動部最低工資公告   | Tailwind `emerald` | 同上，換成 `emerald`                                                                                          | 同上，換成 `emerald`                                                                      |
| 無法驗證的條號／代號 | Tailwind `amber`   | `rounded bg-amber-100 px-1 text-amber-900`（深色 `amber-900/40`、`amber-100`），後面加 `（無法驗證）`，不可點 | 無卡片                                                                                    |
| 錯誤訊息             | Tailwind `red`     | `text-sm text-red-600`（深色 `red-400`）                                                                      | —                                                                                         |

問答、函釋、最低工資公告、無法驗證、錯誤目前直接用 Tailwind 色票，還沒有 token；新增同類元件時照上表的 class 寫，整理成 token 的建議見第 12 節。

### 2.4 對比度（WCAG）

| 組合                                          | 淺色 | 深色 |
| --------------------------------------------- | ---- | ---- |
| `foreground` / `background`                   | 15.6 | 15.6 |
| `muted` / `surface`                           | 7.8  | 7.7  |
| `muted` / `primary-tint`                      | 6.6  | 7.0  |
| `primary-strong` / `surface`                  | 10.3 | 9.5  |
| `on-primary` / `primary`（主要按鈕）          | 5.8  | 7.5  |
| `on-primary` / `primary-strong`（使用者泡泡） | 10.3 | 10.4 |
| `cite-fg` / `cite`                            | 5.8  | 8.1  |
| `line` / `surface`（輸入框邊框）              | 1.3  | 1.35 |

文字組合都達到 AA（4.5:1）。`line` 只適合當裝飾性分隔線；當作輸入框「唯一的邊界」時不到非文字元素的 3:1（見第 12 節）。

---

## 3. 字體

- 字型：**Noto Sans TC**（`next/font/google`，變數 `--font-noto-sans-tc`，`preload: false`、`display: swap`），後備 `system-ui, sans-serif`。Tailwind class `font-sans` 已指向它，body 預設套用。
- `<html lang="zh-Hant-TW">`，`antialiased`。

### 3.1 字級

| 角色             | class                                               | 大小／行高  | 用在                                                       |
| ---------------- | --------------------------------------------------- | ----------- | ---------------------------------------------------------- |
| 首頁標題         | `text-[28px] sm:text-4xl leading-snug font-black`   | 28px → 36px | 首頁 hero `h1`（手機 `primary-strong`，桌機 `foreground`） |
| 首屏收起後的標語 | `text-[15px] sm:text-xl font-black leading-normal`  | 15px → 20px | 開始對話後取代首屏的一行標語                               |
| 頁面標題         | `text-2xl font-black`                               | 24px        | 說明頁 `h1`                                                |
| 段落標題         | `text-lg font-bold`                                 | 18px        | 說明頁 `h2`                                                |
| 網站名稱         | `text-[17px] sm:text-lg font-black tracking-wide`   | 17px → 18px | 頁首 Logo 文字                                             |
| 回答內文         | `leading-8`（16px）                                 | 16px / 32px | `AnswerText`，行高拉開讓條號標籤不擠                       |
| 內文             | 預設 16px，`leading-7`                              | 16px / 28px | 首屏說明、說明頁                                           |
| 小內文           | `text-sm leading-6`                                 | 14px / 24px | 卡片本文、按鈕、對話框、頁尾                               |
| 區塊小標         | `text-sm font-bold text-muted`                      | 14px        | 「引用條文」「熱門問題」                                   |
| 說明／註腳       | `text-xs`（`leading-5`）                            | 12px        | 提示文字、日期、資料核對日期                               |
| 頁尾欄標         | `text-xs font-bold tracking-widest text-foreground` | 12px        | 「資料來源」                                               |
| 選單連結         | `text-[15px]`                                       | 15px        | 頁首選單                                                   |
| 首屏清單         | `text-sm font-bold`                                 | 14px        | 手機首屏的兩行打勾清單                                     |

字重只用 `font-medium`（500）、`font-bold`（700）、`font-black`（900，只給 Logo 文字與頁面標題）。數字表格用 `tabular-nums`。

---

## 4. 間距與版面

### 4.1 容器與斷點

- 內容寬度：**`max-w-3xl`（768px）置中**，左右 `px-4`（16px）。頁首、主內容、頁尾都用同一個容器，所以三者左緣對齊。
- 主要斷點：**`sm`（640px）**。手機與桌機的版面差異幾乎都掛在 `sm:`；`md:` 只用在首頁小鵲變大（`md:w-52`）。新元件只需要考慮「< 640」與「≥ 640」兩種。
- 頁面結構（`app/layout.tsx`）：`body` 是 `flex min-h-full flex-col`，頁首 → `main`（`flex-1`）→ 頁尾，頁尾永遠在底部。
- 首頁 `main`：`gap-8`，桌機 `sm:pt-12`；說明頁 `pt-10 gap-6`。

### 4.2 間距刻度

用 Tailwind 預設 4px 刻度，實際常用的只有這幾個，請沿用：

| 值                   | 常見用途                                       |
| -------------------- | ---------------------------------------------- |
| `1`／`1.5`（4／6px） | 標籤內距、chip 之間、輸入框內距 `p-1.5`        |
| `2`（8px）           | **最常用**：元件內元素間距、卡片列表間距       |
| `3`（12px）          | 頁尾區塊內、手機首屏內                         |
| `4`（16px）          | 卡片內距 `p-4`、泡泡內的區塊間距、容器左右邊距 |
| `5`（20px）          | 回答泡泡桌機左右內距、主要按鈕左右             |
| `6`（24px）          | 對話列表訊息之間、說明頁段落之間               |
| `8`（32px）          | 首頁大區塊之間、頁尾兩欄之間                   |
| `12`（48px）         | 頁尾與上方內容（`mt-12`）、首頁桌機上方        |

### 4.3 點擊區域

可點的東西高度至少 40px：主要／次要按鈕 `min-h-11`（44px），膠囊按鈕 `min-h-10`（40px），手機頁首圖示按鈕 `size-11`。

---

## 5. 圓角

| class          | 大小 | 用在                                                           |
| -------------- | ---- | -------------------------------------------------------------- |
| `rounded`      | 4px  | 問答／函釋／無法驗證標籤                                       |
| `rounded-md`   | 6px  | 條號標籤、「台灣」徽章、讀取中的條號 chip                      |
| `rounded-lg`   | 8px  | 桌機頁首選單連結                                               |
| `rounded-xl`   | 12px | **按鈕**、卡片（條文／問答／函釋）、對話框內的選項、文字輸入框 |
| `rounded-2xl`  | 16px | **容器**：回答泡泡、使用者泡泡、輸入框外框、對話框、查不到的框 |
| `rounded-full` | —    | 膠囊按鈕（熱門問題、送來卡片提示）、頭像、狀態圓點、骨架線     |

對話泡泡的「尾巴」用把一個角縮小表示：小鵲的回答 `rounded-2xl rounded-tl-sm`（左上），使用者 `rounded-2xl rounded-br-sm`（右下）。

規則：可以按的單一元件用 `xl`，裝東西的大容器用 `2xl`，行內標籤用 `md` 以下。

---

## 6. 陰影與層級

這個網站以**邊框 + 底色差**分層，幾乎不用陰影。陰影只給「浮在內容上方」的東西：

| class       | 用在                                                             |
| ----------- | ---------------------------------------------------------------- |
| `shadow-md` | 「送來 N 張條文卡 ↓」提示                                        |
| `shadow-lg` | 浮在輸入框上方的對話框（選題、截圖整理結果）、條號標籤的預覽浮窗 |

一般卡片、泡泡、頁首都**不加陰影**。

z-index：`z-10` 小鵲與提示（輸入框上方）、`z-20` 對話框、`z-50` 條號標籤的預覽浮窗（`position: fixed`，要蓋過貼底的輸入列）。3D 小鵲畫在固定的透明畫布上（`hero-scene.ts`），不放進文件流。

---

## 7. 動態

所有動畫 class 都在 `app/globals.css`，且都列在最後的 `@media (prefers-reduced-motion: reduce)` 裡關掉。**新增動畫時一定要加進那個清單**（`animation` 設 `none`、`transition` 設 `none`、純裝飾的元素 `display: none`），關掉時要有合理的靜態畫面（例如卡片直接出現、首屏直接收起）。用 JS 播的動畫（Web Animations API、捲動）要自己檢查 `prefers-reduced-motion`，改成瞬間跳轉。

| 類型                              | 長度／曲線                                                    | class                                                                  |
| --------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 微互動（提示出現、chip 依序出現） | 0.3s ease-out                                                 | `.sources-toast`、`.pending-chip`（每個延遲 0.08s）                    |
| 問題泡泡進場（右下滑入）          | 0.25s ease-out                                                | `.message-enter-user`                                                  |
| 回答泡泡進場（往上淡入）          | 0.3s ease-out，送出後 0.12s 開始（= `ANSWER_ENTER_DELAY_MS`） | `.answer-enter`（只在等待畫面；delay 由 `Chat.tsx` 依送出時間點設定）  |
| 回答文字淡入（骨架線換成文字）    | 0.25s ease-out，只淡入不位移                                  | `.answer-reveal`（只在串流中加）                                       |
| 卡片落下                          | 0.45s ease-out，每張延遲 0.12s                                | `.deliver-card`（`--deliver-index`）、未進畫面時 `.deliver-wait`       |
| 小鵲飛走                          | 0.5s `cubic-bezier(0.5,0,0.75,0)`                             | `.perch-depart`（= `PERCH_DEPART_MS`）                                 |
| 小鵲飛回                          | 0.6s `cubic-bezier(0.2,0.8,0.3,1)`                            | `.perch-return`（= `PERCH_RETURN_MS`）；起點往右偏手機 20px、桌機 72px |
| 讀取中                            | 1.2–1.4s 循環                                                 | `.skeleton`、`.status-pulse`、`.answer-caret`                          |
| 小鵲待機                          | 3.6–11s 循環                                                  | `.magpie-breath`、`-eye`、`-head`、`-tail`、`-folded`、`-stretch`      |
| 預覽浮窗淡入                      | 0.15s ease-out                                                | `.cite-popover`                                                        |
| 句子標示                          | 0.2s ease-out（`transition`）                                 | `.cite-sentence` → `.cite-sentence-lit`                                |
| 條號蓋章（串流中標籤剛出現）      | 0.32s `cubic-bezier(0.2,0.9,0.3,1.2)`（略微回彈）             | `.cite-stamp`                                                          |
| 卡片閃外框（點標籤跳到卡片後）    | 1.2s ease-out（Web Animations API，寫在 `CitationTag.tsx`）   | 顏色取自卡片的 `--flash` 變數                                          |
| 首屏收成標語                      | 0.5s ease（`grid-template-rows`）＋ 0.35s 淡出                | `.hero-fold`、`.hero-tagline`、`.home-main`                            |
| 首屏羽毛飄落                      | 1.1s ease-in-out（= `FEATHER_MS`）                            | `.hero-feather`                                                        |

hover 只換顏色（`hover:border-primary`、`hover:text-primary-strong`、`hover:bg-background`），不做位移或縮放；唯一例外是首頁小鵲 hover 會跳一下。

---

## 8. 元件

下面每個元件都寫「目前的 class」，新做類似的東西直接照抄，不要另外發明一組。

### 8.1 按鈕

| 種類             | class                                                                                                                                                                       | 例子                                 |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| 主要             | `min-h-11 rounded-xl bg-primary px-5 font-bold text-on-primary disabled:opacity-40`                                                                                         | 送出（對話框內用 `px-4 text-sm`）    |
| 次要（外框）     | `min-h-11 rounded-xl border border-line px-3 text-sm text-primary-strong disabled:opacity-40`                                                                               | 「照原本的問題一起問」               |
| 文字按鈕         | `min-h-11 rounded-xl px-3 text-sm text-muted`                                                                                                                               | 返回修改、取消                       |
| 膠囊（建議問題） | `min-h-10 rounded-full border border-line bg-surface px-4 text-sm hover:border-primary hover:text-primary-strong`                                                           | 熱門問題、還沒問的問題               |
| 選項             | `w-full rounded-xl border border-line px-3 py-2.5 text-left text-sm hover:border-primary hover:bg-background`                                                               | 選題對話框的每一題                   |
| 圖示按鈕         | `flex size-11 items-center justify-center rounded-xl text-primary-strong`                                                                                                   | 手機頁首的 ⓘ                         |
| 圖示＋文字按鈕   | `flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl px-2.5 text-sm text-primary-strong hover:bg-background disabled:opacity-40`；文字 `hidden sm:inline` | 輸入框裡的「傳截圖」（手機只剩圖示） |

每個畫面最多一個主要按鈕。停用狀態一律 `disabled:opacity-40`。只有圖示的按鈕要有 `aria-label`；圖示用 24×24 viewBox、`stroke="currentColor" strokeWidth="2"` 線條風格，大小 20–22px。

按鈕內的讀取中：`size-5 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none`。

### 8.2 輸入框

- 外框：`relative flex gap-1.5 rounded-2xl border border-line bg-surface p-1.5 focus-within:border-primary`，由左到右放「傳截圖」圖示按鈕、文字框、送出按鈕。
- 文字框本身：`bg-transparent px-3 py-2 outline-none placeholder:text-muted/70`（focus 樣式由外框的 `focus-within` 負責）。
- 整個表單 `sticky bottom-0 bg-background py-4`，永遠貼在畫面底部；下面一行 `text-xs text-muted` 提示。
- 對話框裡的單獨輸入框：`rounded-xl border border-line bg-background px-3 py-2`。

### 8.3 對話泡泡

| 角色       | class                                                                                                                                                                                                                                                                                                    |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 使用者     | `max-w-[85%] self-end rounded-2xl rounded-br-sm bg-primary-strong px-4 py-2.5 whitespace-pre-wrap text-on-primary`                                                                                                                                                                                       |
| 小鵲回答   | 外層 `flex items-start gap-2 sm:gap-3`：頭像 + `flex min-w-0 flex-1 flex-col gap-4 rounded-2xl rounded-tl-sm border border-line bg-surface px-4 py-4 sm:px-5`                                                                                                                                            |
| 查不到     | `flex flex-col gap-3 rounded-2xl border border-dashed border-line bg-surface px-5 py-4`（虛線框、不放頭像）                                                                                                                                                                                              |
| 勞動部原文 | 同小鵲回答，本文上方加標示 `w-fit rounded bg-sky-100 px-1.5 text-xs text-sky-900 dark:bg-sky-900/50 dark:text-sky-100`「勞動部常見問答原文」（顏色同問答卡片的類型標籤）；操作列下方放次要按鈕「請小鵲依條文回答」與一行 `text-xs text-muted` 說明，只在最後一則顯示；不顯示「下一步」區塊（2026-12-31） |
| 頭像       | `mt-1 shrink-0 rounded-full bg-surface p-1 ring-1 ring-line` 包 `MagpieMark detailed={false}`，`size-6 sm:size-7`                                                                                                                                                                                        |

訊息列表 `flex flex-col gap-6`，`aria-live="polite"`。

進場動畫（2026-12-03）：使用者泡泡加 `.message-enter-user`。回答泡泡只在等待畫面（`PendingAnswer`）加 `.answer-enter`；等待畫面送出後會從「獨立的一則」換成「回答訊息裡的一則」而重新掛載，所以送出時記下時間點（`enterAt`），掛載時把 `animation-delay` 設成「0.12s − 已經過的時間」，動畫接續播、不會重播閃一下。出字後回答文字（`AnswerText` 的 `<p>`）只在串流中加 `.answer-reveal`，回答完成後換成「查不到」虛線框時不再淡入一次。淡入只用 `opacity`，不用 `transform`，以免影響條號預覽浮窗的定位。

### 8.3.1 回答操作列與停止按鈕（2026-12-03）

- **操作列**：回答完成（或停止）後，放在回答本文下方、卡片區上方，`-mx-2.5 flex flex-wrap items-center gap-1`，按鈕用 8.1 的「圖示＋文字按鈕」（手機也顯示文字）。查不到的虛線框裡也有。
  - 「複製回答」：複製問題、回答本文、依據清單（只列回答有引用、通過引用檢查的來源，連結來自檢索結果）與出處聲明，格式在 `lib/answer-copy.ts`。按了換成勾勾＋「已複製」2 秒；剪貼簿失敗時顯示「無法複製」。文字放在 `aria-live="polite"`。
  - 使用者按了停止的回答：前面加「已停止回答」（`text-sm text-muted`），最後一則另有「重新回答」（重新整理圖示）。停止的回答保留已出來的文字與卡片，不用查不到的虛線框。
- **停止按鈕**：回答進行中時，輸入框的「送出」換成次要（外框）按鈕「停止」（方塊圖示），`flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-line px-3 text-sm text-primary-strong`。按了會中斷伺服器端的產生（不再花 token，也不寫進回答快取）。
- **錯誤與還沒出字就停止**：一行說明（錯誤 `text-red-600`、停止 `text-muted`），旁邊次要按鈕「重試」／「重新回答」。還沒出字就停止時不留空白的回答泡泡：回答訊息還沒建立時放在對話列表下方，已建立（內容是空的）時取代那則回答；不是最後一則的只顯示「已停止回答」。
- 一律只有圖示＋文字或文字，不放小鵲；重新回答時小鵲一樣飛出去找條文。

### 8.4 讀取中（回答還沒出字）

放在小鵲回答泡泡裡：

1. 狀態列：`text-sm font-bold text-primary-strong` + `.status-pulse size-2 rounded-full bg-primary` 圓點。
2. 找到的條號 chip（只來自檢索結果）：`.pending-chip rounded-md bg-background px-2 py-0.5 text-xs text-muted ring-1 ring-line`，最多 4 個，其餘寫「等 N 條」。
3. 三條骨架線：`.skeleton h-3 rounded-full`，寬 92%／84%／58%。
4. 出字後，結尾加 `.answer-caret` 閃爍游標。

### 8.5 條號標籤（回答內文）

規格見 2.3 節。共同規則：

- 只有通過引用檢查（`lib/citations.ts` 等）的條號／代號才做成 `CitationTag`（`app/components/CitationTag.tsx`，`<a href="#卡片id">`、`no-underline`）。
- 互動：
  - 滑鼠裝置：滑過顯示**預覽浮窗**，點了平滑捲到下方卡片，卡片閃一下外框。
  - 觸控裝置：第一下顯示預覽，再點一下（或按浮窗裡的按鈕）才捲過去。
  - 串流中標籤剛出現時播 `.cite-stamp` 蓋章動畫；卡片要等回答完成才出現，所以串流中只能預覽、不能跳轉。
  - 滑鼠移到某張卡片上時，回答裡引用它的句子用 `primary-tint` 底色標出（`.cite-sentence-lit`，分句邏輯在 `lib/answer-sentences.ts`）。
- 預覽浮窗：`cite-popover fixed z-50 flex flex-col gap-1.5 rounded-xl border border-line bg-surface p-3 text-sm shadow-lg`，內容依序是類型（`text-xs font-bold text-muted`）、標題（`font-bold`）、函釋的字號日期（`text-xs text-muted`）、本文前 120 字（`text-foreground/85`）。預設放標籤下方，下方被輸入列擋住時改放上方，左右不超出視窗。滑鼠裝置 `role="tooltip"`，觸控裝置 `role="dialog"`。**預覽內容只來自這一輪的檢索結果**，和卡片同一個規則。
- 沒通過的用 amber 樣式、不可點，後面加 `<span className="ml-1 text-xs">（無法驗證）</span>`，`title` 說明原因。
- 條文標籤比其他標籤稍大一點（`rounded-md px-1.5 font-medium`），因為條文是主要依據。
- **同上**：一句只有一個標註、而且跟前一句指向同一個來源時（判斷在 `lib/answer-sentences.ts` 的 `sameAsPrevious`），標籤字改成「同上」，樣式 `rounded-md px-1 text-sm text-muted underline decoration-dotted underline-offset-4 hover:bg-cite hover:text-cite-fg`，`aria-label` 寫「同上：勞基法第 38 條」。一樣可預覽、可點。避免條列時每一點都重複整串條號；第一次出現的、一句有好幾個標註的、沒通過引用檢查的都不縮。

### 8.6 來源卡片

三種卡片共用骨架：

```
<article id=… class="scroll-mt-4 rounded-xl p-4 target:ring-2 target:ring-{色}">
  <header class="flex flex-wrap items-baseline gap-x-2">（類型標籤）<h3 class="font-bold">標題</h3></header>
  （本文：太長時用 <details>，summary 是摘要 text-sm leading-6）
  （連結列：text-sm，underline underline-offset-2，結尾「↗」，target="_blank" rel="noopener noreferrer"）
  （說明：text-xs text-muted，例如「勞動部說明，不是法律條文」）
</article>
```

| 卡片                    | 外觀                                                                       | 必要內容                                                                                                                                                                     |
| ----------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 條文 `CitationCard`     | `bg-background`，無邊框，`target:ring-primary`，`[--flash:var(--primary)]` | 法規名＋第 N 條、章節（`text-xs text-muted`）、本文、法務部原文連結、（有的話）勞動部說明連結                                                                                |
| 問答 `FaqCard`          | sky 邊框＋淡底，`[--flash:var(--color-sky-500)]`                           | 「勞動部問答 A」標籤、問題、答案、原文連結、「勞動部說明，不是法律條文」                                                                                                     |
| 函釋 `InterpCard`       | violet 邊框＋淡底，`[--flash:var(--color-violet-500)]`                     | 「勞動部函釋 A」標籤、主旨、發文機關・字號・日期、原文連結、「勞動部的行政解釋，不是法律條文…」                                                                              |
| 最低工資公告 `WageCard` | emerald 邊框＋淡底，`[--flash:var(--color-emerald-500)]`                   | 「勞動部公告 A」標籤、名稱（生效日起）、「現在生效／已公告、尚未生效」、每月・每小時金額、發布日期・核對日期、勞動部頁面連結、「勞動部依最低工資法公告的金額，不是法律條文」 |

每張卡片都要設 `--flash`（跳到卡片時閃的外框色，和 `target:ring-*` 同色）。卡片內容只能來自檢索結果（CLAUDE.md RAG 硬規則），不放小鵲。卡片區用 `<section aria-label>` 分組，組標題 `text-sm font-bold text-muted`。進場動畫見第 7 節。

### 8.7 浮動對話框（輸入框上方）

`absolute right-0 bottom-full left-0 z-20 mb-2 flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4 shadow-lg`，`role="dialog"` + `aria-label`。按鈕靠右（`flex justify-end gap-2`），主要按鈕在最右。例子：`QuestionPicker`、`ScreenshotUpload`。

### 8.8 送來卡片提示

`sources-toast absolute … flex min-h-10 items-center gap-1 rounded-full border border-line bg-surface px-4 text-sm font-bold text-primary-strong shadow-md hover:border-primary`，文字「送來 N 張條文卡 ↓」。卡片已在畫面內時不顯示，6 秒後收起。

### 8.9 摺疊區（`<details>`）

`text-sm`，`summary` 用 `cursor-pointer text-muted`，展開內容 `mt-2`。用在「遇到這種情況，可以怎麼做」、「其他檢索到、但回答沒有引用的條文」、長條文。

### 8.10 頁首 `SiteHeader`

|      | 手機（< 640px）                                             | 桌機（≥ 640px）                                |
| ---- | ----------------------------------------------------------- | ---------------------------------------------- |
| 底色 | `bg-primary-tint`，無下框（和首屏連成一片）                 | `bg-surface border-b border-line`              |
| 高度 | 一行，`py-1.5`                                              | `py-3`                                         |
| Logo | `MagpieMark` 30px + 「小鵲勞動法規問答」17px + 「台灣」徽章 | 34px + 18px                                    |
| 選單 | 指南針圖示（導覽）＋ ⓘ 圖示按鈕連到 `/about`                | 「導覽」按鈕＋「使用說明」「資料版本」文字連結 |

「台灣」徽章：`rounded-md border border-line px-1.5 py-0.5 text-xs font-bold text-muted`。

### 8.11 首頁首屏（hero）

|      | 手機（B 方案，2026-12-01）                                                                                                                                                                                                                              | 桌機                                         |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| 底色 | `bg-primary-tint`，左右 `-mx-4` 滿版，接著頁首                                                                                                                                                                                                          | 透明（頁面底色）                             |
| 標題 | 28px、`primary-strong`                                                                                                                                                                                                                                  | 36px、`foreground`                           |
| 說明 | 一句短的                                                                                                                                                                                                                                                | 完整一段（含法規數量）                       |
| 清單 | 兩行打勾清單 `flex items-center gap-1.5 text-sm font-bold text-primary-strong`，前面是 16px 的 `text-primary` 勾勾（24×24 viewBox、`strokeWidth="3"`、`aria-hidden`）（「N 部台灣勞動法規」「每一句都附條號」）。不用膠囊：白底圓角膠囊只給可以點的東西 | 無                                           |
| 小鵲 | `w-40`，右下角站在尾羽色帶上（`-mb-4`），裝置允許時換 3D                                                                                                                                                                                                | 標題右側，`sm:w-44 md:w-52`，裝置允許時換 3D |
| 底邊 | 尾羽色帶滿版、`h-2` 直角                                                                                                                                                                                                                                | 尾羽色帶 `h-1.5` 圓頭                        |

**開始對話後收成一行標語**（2026-12-02 使用者選定，手機與桌機都收）：送出第一題時小鵲飛走，原地飄下一根羽毛（`.hero-feather`）；羽毛飄完，`HeroMagpie` 在空樹枝上加 `data-hero-gone`，`.home-main:has([data-hero-gone])` 讓首屏（`.hero-fold`）收起、換成一行標語（`.hero-tagline`，`aria-hidden`，螢幕閱讀器仍讀 `h1`）。標語：手機 `bg-primary-tint text-[15px] font-black text-primary-strong`，桌機 `sm:text-xl sm:text-foreground`、透明底。尾羽色帶留在標語下方。首頁維持 Server Component，收起只靠 CSS `:has()`。

**尾羽色帶 `TailDivider`**：藍（`primary`，撐滿）＋黑（`foreground`，短）＋白（`surface`，略長），模仿藍鵲尾羽末端。是品牌的識別元素，只用在首頁首屏底邊，不要拿來當一般分隔線。

### 8.12 頁尾 `Footer`

`mt-12 border-t border-line bg-surface text-sm text-muted`。桌機兩欄（左：Logo＋聲明＋1955 專線，右：資料來源列表），手機一欄。最下一列 `border-t border-line text-xs`：資料核對日期＋頁尾連結。聲明與資料來源的**文字是 RAG 硬規則規定的**，不能刪改（見 CLAUDE.md）。頁尾 Logo 用 `MagpieMark detailed={false}`，但不放小鵲插圖。

### 8.13 連結

- 內文中的連結：`underline underline-offset-2`，顏色繼承或 `text-primary-strong`。
- 外部連結：`target="_blank" rel="noopener noreferrer"`，文字結尾加「↗」。
- 選單／頁尾導覽：平常不加底線，`hover:text-primary-strong`。

### 8.14 表格

`w-full text-left text-sm`；表頭 `border-b border-line text-muted`、`th` 用 `font-medium`；列 `border-b border-line/60`；數字欄 `tabular-nums`；外層 `overflow-x-auto` 避免手機橫向捲動整頁。例子：說明頁「資料版本」。

### 8.15 分享預覽圖（OG 圖）

靜態 PNG，版面 1200×630、以 2 倍輸出成 2400×1260（1 倍在 LinkedIn 重新壓縮後會糊），放在 `app/opengraph-image.png`（首頁）與 `app/about/opengraph-image.png`（說明頁），旁邊的 `opengraph-image.alt.txt` 是替代文字。不用 `ImageResponse` 即時產生（PLAN §8 第 12 步）。

| 區塊 | 規格                                                                                                     |
| ---- | -------------------------------------------------------------------------------------------------------- |
| 底色 | `--primary-tint`，底部 22px 尾羽色帶（藍 → 墨黑 44px → 白 88px），同首屏分隔線                           |
| 品牌 | 左上：`MagpieMark` 56px + 「小鵲勞動法規問答」34px 900 + 「台灣」徽章                                    |
| 標題 | 左側 68px 900 `--primary-strong`，行高 1.3；說明頁標題下加一行 28px `--muted` 說明                       |
| 清單 | 左下兩項打勾清單 30px 700，勾勾同首屏清單（8.11）                                                        |
| 小鵲 | 右下約 470px 寬：首頁用「送來條文」姿勢（叼著卡片），說明頁用待機姿勢；`animated={false}` 輸出的靜態 SVG |

熱門問題頁（`public/og/q/<slug>.png`，用 `metadata.openGraph.images` 指定）：同一個版面，品牌下方加「熱門問題」24px 700 `--muted`，標題換成問題（60px 900、寬 640px、`text-wrap: balance`，最多兩行），左下改成「回答引用的條文」22px 700 `--muted` 加單欄打勾清單（26px，最多 4 條，只列通過引用檢查的條號）。

字體 Noto Sans TC。法規數量、標語或熱門問題的回答（`pnpm popular`）改了要重做圖：把 `Magpie` 用 `renderToStaticMarkup` 輸出成 SVG，放進同版面的 HTML，用 Chrome 以 1200×630、`deviceScaleFactor: 2` 截圖。

### 8.16 熱門問題頁（`/q/<slug>`）

| 區塊         | 規格                                                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------------- |
| 外框         | 同說明頁：`mx-auto max-w-3xl px-4`，上方 `pt-8 sm:pt-12`，區塊間 `gap-6`                                                  |
| 麵包屑       | `text-sm text-muted`「首頁 ／ 熱門問題」，首頁是連結                                                                      |
| 標題         | 問題本身，`text-2xl font-black leading-snug`；手機 `text-primary-strong`、桌機 `sm:text-3xl sm:text-foreground`（同首屏） |
| 回答         | 和對話區的回答泡泡同一組 class（頭像 + `rounded-2xl rounded-tl-sm border` 泡泡）、同樣的條號標籤與卡片，但沒有送卡片動畫  |
| 產生說明     | `text-sm leading-6 text-muted`：模型、產生日期、以條文原文為準、1955 專線                                                 |
| 主要按鈕     | 「問小鵲其他問題」連回首頁，主要按鈕樣式（8.1）；整頁只有這一個主要按鈕                                                   |
| 其他熱門問題 | 膠囊連結（8.1 膠囊），連到各題的 `/q/<slug>`                                                                              |

---

### 8.17 首頁導覽（driver.js，2026-12-29）

點擊引導：要點的步驟有手指示範，使用者真的點了才往下（driver.js 的動作步驟，「下一步」先停用）。

- 入口：頁首「導覽」（手機是指南針圖示按鈕，規格同 ⓘ）、首頁輸入框下方提示文字結尾的「看導覽」（連結樣式的文字按鈕）。不自動開始。
- 步驟（文案在 `lib/tour.ts`）：點輸入框 → 逐字打出「特休有幾天？」（每字 140ms）→ 按送出 → 看回答 → 點「複製回答」（打勾停 1 秒）→ 點「傳截圖」（導覽中不打開選檔視窗，使用者手邊不一定有截圖）→ 看截圖示範，按「完成」結束。已經有對話時從看回答開始。
- 導覽框：`.tour-popover`（`app/globals.css`），樣式同 8.7 浮動對話框：`surface` 底、`line` 邊框、16px 圓角、`shadow-lg`、16px 內距，最寬 340px（手機留左右各 16px）。標題 16px 粗體、內文 14px／行高 1.75、進度「3 / 6」用 `muted` 12px。點擊步驟的導覽框放在目標上方（手從指尖往下長，放下方會蓋住）。
- 指示列（「點一下輸入框」）：`primary-tint` 底、`primary-strong` 字、`primary` 圓點閃爍、12px 圓角；做到後維持 driver.js 預設的綠底打勾（表示完成）。
- 按鈕：「下一步／完成」是主要按鈕（`primary` 底），停用時透明底、`muted` 字；「上一步」是文字按鈕（`muted`），右上關閉 44×44；高度都 44px（4.3）。
- 框線：圓角 16px、外推 6px；遮罩用 driver.js 預設的半透明黑。點擊步驟只有框住的元素能點，點錯地方導覽框晃一下；看的步驟框住的元素不能點。
- 引導手指（`app/components/tour-finger.ts`、`.tour-finger`）：44×55 的手，`surface` 填色、`foreground` 外框、淡陰影，指尖對準目標（寬的元素對準左邊 56px 內），每 1.2 秒點一下、指尖擴散一圈 `primary` 水波。`position: fixed` 跟著目標移動，不攔點擊，z-index 高過導覽框。指尖下方不到 64px（手機貼底的輸入列）時，手轉 90 度從右邊橫著指。打字時收起。
- 動態：淡入、平滑捲動、手指點擊與水波、截圖示範動畫都列進 `prefers-reduced-motion` 關掉（手指停在目標上不動、示範題一次填好）。
- 文案照第 10 節語氣：短句、說明做什麼，不寫成廣告。
- 「截圖變成問題」那一步（最後一步）的示範動畫（`app/components/screenshot-demo.ts`、`globals.css` 的 `.shot-*`）：這一步的導覽框加寬到 440px（`.tour-popover-wide`，手機一樣留左右各 16px），動畫放在標題與說明之間，高 330px、`background` 底、12px 圓角、聊天字 13px，一輪 10 秒一直重播：五句聊天每 0.8 秒出現一句（0.3–3.7 秒）→ 白光截圖、聊天框加 `primary` 外框並縮進圖片按鈕（4.4–6.8 秒）→ 按鈕亮一下 `primary-tint` → 浮出確認窗（7.2–9.6 秒）並示範按下「用這段文字提問」（8.8 秒，按鈕縮一下、外圈 `primary-tint`）。
  - 聊天畫面照 `eval/screenshots` 測試圖片的樣子（2026-12-30）：藍灰底、對方白色泡泡、自己綠色泡泡，泡泡上方標「老闆」「我」，老闆與我來回五句，一看就是通訊軟體的截圖；不放任何 App 的標誌或名稱。
  - 確認窗照 `ScreenshotUpload` 的實際確認窗縮小：說明「系統從截圖整理出下面的問題…」、`background` 底的問題框、「取消」文字按鈕與 `primary`「用這段文字提問」、不保存與遮個資的提醒。
  - 這幾個顏色是「別的 App 的截圖」，不是本站介面，所以例外寫成 `.shot-demo` 裡的區域變數（`--shot-chat-bg` 等），不用品牌 token，深色模式也維持原樣。
  - 對話內容選勞資都會遇到的情境（公司想統一排特休），維持中立。
  - 閃光是白色（例外：相機閃光，深色模式也是白光）。
  - 減少動態效果時改成靜態圖：左上角縮小的聊天截圖（0.42 倍），整理好的確認窗疊在上面，高度不變。
  - 整個動畫 `aria-hidden`，外層 `role="img"` 加 `aria-label` 說明在示範什麼。

## 9. 小鵲使用規範

小鵲是台灣藍鵲，角色是「帶路的服務員」：聽懂問題、找條文、把條文送回來。

### 9.1 形態

| 元件                               | 用途                                                                                                                                        |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `MagpieMark`（48×48 viewBox）      | 標誌：頁首、頁尾、回答頭像、網站圖示（`app/icon.svg`）。16–24px 時傳 `detailed={false}`（省略眼睛與尾羽白斑）                               |
| `Magpie pose=…`（260×240 viewBox） | 插圖：`idle` 待機、`typing` 看輸入框、`flying` 飛行（可 `carrying` 叼卡片）、`delivering` 送來條文、`notFound` 查不到（低頭、空卡片虛線框） |
| `Feather`                          | 小鵲飛走找條文時，留在輸入框上的一根羽毛；首頁小鵲飛走時，原地飄落的羽毛                                                                    |
| 3D 小鵲（`hero-scene.ts`）         | 只在首頁首屏，見 9.3                                                                                                                        |

### 9.2 出現在哪裡

| 可以                                                                                            | 不可以                                                                 |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 頁首／頁尾 Logo、回答頭像、首頁首屏、輸入框上（停在送出按鈕上方，依狀態換姿勢）、讀取中、查不到 | 條文／問答／函釋卡片、頁尾聲明文字旁、回答內文；也不用小鵲的口吻寫回答 |

造型維持幾何簡潔，不畫大頭 Q 版。同一個畫面只會有一隻小鵲（首頁小鵲在畫面上時，輸入框上不放鳥；送出第一題時飛到輸入框，由 `magpie-bus.ts` 交接）。

### 9.3 3D 小鵲

- 只在**首頁**，手機與桌機都有，同時要符合：支援 WebGL、沒開「減少動態效果」、沒開省流量。頁面跑起來後才動態 `import()` Three.js（gzip 約 135KB），不影響首次載入；失敗就維持 SVG。
- **手機也用 3D**（2026-12-02 使用者決定；12-01 曾因多 135KB、全螢幕畫布持續 60fps 耗電而只給桌機）。省電做法：佔位框捲出畫面（`IntersectionObserver`，留 50px）就停掉整個動畫迴圈，飛行中例外；觸控裝置（`pointer: coarse`）待機時降到約 30fps，飛行時照常；待機時畫布只包住小鵲（約 8.2×6.6 個模型單位，跟著佔位框移動），飛行時才放大成全螢幕，避免全螢幕的透明畫布每一幀都要合成；分頁在背景時瀏覽器本來就會暫停。
- 互動：桌機頭跟著游標轉、滑鼠移上去輕跳；觸控時點一下小鵲會輕跳，點畫面其他地方小鵲會轉頭看過去。
- 身體動作照真鳥的行為設計，計算放在 `app/components/magpie-motion.ts`（有 Vitest 測試），數字都是起始值，以實際畫面調整：
  - **跳，不走路**：在樹枝上兩腳一起跳。每一跳是「蹲低蓄力 0.09 秒（身體下沉、往前傾、尾巴微翹）→ 空中拋物線 0.18 秒 → 落地蹲一下吸收衝擊 0.12 秒」；落地時尾巴被甩上去，用阻尼彈簧擺兩三下才停。連跳之間停 0.12–0.35 秒，間隔不固定。
  - **腳**：照真鳥的構造分成藍色羽毛蓋住的脛、橘紅色的跗蹠與四根腳趾（三前一後），看得到的關節是腳踝、彎向後方；每一幀從髖關節（跟著上半身）與腳掌位置用兩節 IK 算出腳踝，所以蹲下時是腳踝折起來，腳趾仍抓著樹枝。起跳後腳收到身體下面、腳趾捲起；快落地時腳往前伸、腳趾張開；落地後腳趾抓緊，伸出去的腳隨身體跟上。待機時偶爾換腳站：一隻腳抬起、腳趾張開再抓回樹枝，重心稍微移到另一隻腳。飛行時腳收起、腳趾捲起。
  - **一跳轉身**：同樣的蹲→跳→落地，在空中轉完（經過正面，不背對畫面）。
  - **空中的身體與尾巴**：起跳時頭朝上、快落地時頭朝下；蓄力時尾羽開始張開，空中完全散開成扇形保持平衡，落地後慢慢收起。起跳與落地時頭慢半拍往下點一下再回來（阻尼彈簧）。
  - **受驚**：游標以超過 1500px/秒的速度掠過小鵲 170px 內，就往遠離游標的方向小跳一下、抖一下翅膀，羽毛收緊、身體壓低、頭往後縮，1.2 秒內慢慢放鬆；3 秒內不會再嚇到。點擊不算。
  - **頭一頓一頓地轉**：停住 0.4–1.3 秒，再約 0.07 秒快速轉到新方向；目標差超過 0.2 弧度才會提早轉，游標小幅晃動時頭不動。轉頭時約三成機率歪頭，像用單眼看。
  - **觸發條件**：游標（或打字時的輸入框）在背後超過 110px、停留 0.6 秒就轉身；在前方超過 260px、停留 1 秒就往前跳最多 3 下，不跳出樹枝（離中間最多 0.6 個模型單位）。動作結束後停 0.8–1.2 秒才做下一個。
  - **待機**：每 2.5–6.5 秒隨機彈一下尾巴、抖一下翅膀或換腳站；沒有游標也沒在打字時，每 6–11 秒隨機跳幾下、轉身、蓬羽毛、伸展翅膀或理毛（頭轉到背後、低頭啄朝鏡頭那一側的翅膀三下，翅膀微微抬起，共 1.8 秒）（手機也看得到）。滑鼠移上去（觸控時點一下）原地跳高一點並拍翅膀。
  - **起飛**：先蹲 0.12 秒再起飛，從當下的位置出發。飛行時尾羽半開；往上飛頭朝上、往下飛頭朝下（2026-12-04 修正：之前面向左飛時上下相反）。
  - 動畫速度用經過的時間計算，觸控裝置降到 30fps 時動作快慢不變。
- 造型比 SVG 細一些，照台灣藍鵲的特徵：五根一層一層疊的長尾羽（中間最長、末端黑帶與白斑）、黑色從頭延伸到脖子與上胸、翅膀照真鳥的結構：一段被覆羽蓋住的手臂，沿著手臂長出 9 根飛羽（靠身體 4 根次級飛羽、集中在手腕 5 根初級飛羽，末端白邊）；收起時飛羽順著手臂疊在背上，張開（飛行、拍翅、伸展、抖翅膀）時像扇子散開，最內側往後緣、最外側順著手臂往外伸，往下拍時散得更開、往上收時稍微併攏（`featherAngle`）。比例照實際：台灣藍鵲翼長約 20cm、頭加身體約 27cm（全長 63–68cm 減尾巴 34–42cm），收起的翅膀約是頭加身體的 0.74 倍，蓋住大半個身體側面，翼尖疊在尾巴根部上方、往身體中線收攏、腳下的樹枝有淡淡的接觸陰影（跳起來時變淡）。SVG 小鵲維持兩根尾羽的簡化造型。
- 3D 的顏色要和 SVG 小鵲一致（同一組品牌色，見 2.2），比例相近。

---

## 10. 文字與語氣

- 中立、清楚、短句；對象是員工、主管、人資，不偏任何一方。
- 條號格式：「勞基法第 32 條」「第 9-1 條」（中文「第」、阿拉伯數字、半形空格）。
- 一定要分清楚「法律規定」和「勞動部說明／行政解釋」，卡片與區塊標題都要寫出來。
- 中文與英數之間加半形空格（「Gemini 3.8 Flash」「1955 專線」）。全形標點。
- 免責聲明的固定文字見 CLAUDE.md，不自行改寫。

---

## 11. 無障礙

- 對比度見 2.4 節，新顏色組合要達 AA。
- 動畫都要能被 `prefers-reduced-motion` 關掉。
- 裝飾性的小鵲 `aria-hidden`；有意義時給 `label`（`role="img"`）。只有圖示的按鈕要 `aria-label`。
- 對話列表 `aria-live="polite"`；對話框 `role="dialog"` + `aria-label`；區塊用 `<section aria-label>`。
- 點擊區域至少 40px（4.3 節）。
- 錨點捲動的目標加 `scroll-mt-*`，避免被貼底輸入列或頁首蓋住。

---

## 12. 目前不一致的地方與整理建議（尚未執行）

以下是盤點時發現、還沒照上面規則統一的地方。每一項都是**不改外觀**或**小幅改外觀**的整理，要先跟使用者確認再做，一次做一項：

1. **資料來源色還沒有 token**：問答（sky）、函釋（violet）、最低工資公告（emerald）、無法驗證（amber）、錯誤（red）直接寫 Tailwind 色票，而且每處都要另外寫 `dark:`。建議在 `globals.css` 加 `--faq-*`、`--interp-*`、`--unverified-*`、`--danger` token（值先照現在的顏色，外觀不變），元件改用 `bg-faq`、`text-interp-fg` 這類 class，深色模式就跟其他 token 一樣自動切換。
2. **小鵲品牌色寫了三份**（`Magpie.tsx`、`hero-scene.ts`、`HeroMagpie.tsx`）：建議抽成 `app/components/magpie-colors.ts` 一份常數，SVG 與 Three.js 都從這裡讀。
3. **任意值字級**（`text-[28px]`、`[17px]`、`[15px]`、`[13px]`）：建議在 `@theme` 加具名字級（例如 `--text-hero-mobile: 28px`），或改用最接近的標準字級（需看過畫面再決定）。
4. **沒有統一的鍵盤 focus 樣式**：目前除了輸入框外框，按鈕與連結都用瀏覽器預設外框。建議加一條全站規則，例如 `focus-visible:outline-2 outline-offset-2 outline-primary`。
5. **輸入框邊框對比不足**：`line` 對 `surface` 只有 1.3:1，輸入框沒有 focus 時邊界不明顯（WCAG 1.4.11 建議 3:1）。可考慮輸入框外框改用較深的邊框色（例如新增 `--line-strong`）。
6. **重複的 class 組合**：按鈕、膠囊、卡片骨架各在好幾個檔案重寫一次。等第 1、4 項做完後，可以把按鈕抽成 `Button` 元件（或用 `@utility` 定義 `btn-primary` 這類 class），之後改按鈕樣式只要改一處。
7. **（可選）活的樣式頁**：做一個 `/design` 頁面，把 token 與元件實際渲染出來（類似 Storybook 但不用另外裝），方便之後設計討論時對照。

---

## 13. 變更紀錄

| 日期       | 內容                                                                                                                                                                                                                                                                                                                                                                          |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-02 | 第一版：從線上版本（含手機 B 方案首屏）整理 token、元件與小鵲規範                                                                                                                                                                                                                                                                                                             |
| 2026-12-02 | 補上同日合併的改動：條號標籤預覽浮窗、卡片閃外框（`--flash`）、句子標示、蓋章動畫、首屏收成標語與羽毛飄落、「傳截圖」改成圖示按鈕                                                                                                                                                                                                                                             |
| 2026-12-02 | 手機也顯示 3D 小鵲：看不到就停、觸控裝置待機降到 30fps、點畫面時轉頭看過去（原則 5、首屏表格、9.3）                                                                                                                                                                                                                                                                           |
| 2026-12-02 | 小鵲飛回的起點手機改成往右 20px（原本 72px 會超出畫面右緣，把頁面撐寬、輸入框被擠出畫面），桌機維持 72px                                                                                                                                                                                                                                                                      |
| 2026-12-02 | 手機首屏的兩個膠囊徽章改成打勾清單：原本跟可點的熱門問題膠囊太像；白底圓角膠囊只給可以點的東西                                                                                                                                                                                                                                                                                |
| 2026-12-02 | 新增 8.15 分享預覽圖：首頁、說明頁各一張 1200×630 靜態 PNG                                                                                                                                                                                                                                                                                                                    |
| 2026-12-02 | 分享預覽圖改成 2 倍輸出（2400×1260）：1 倍在 LinkedIn 預覽偏糊                                                                                                                                                                                                                                                                                                                |
| 2026-12-02 | 新增 8.16 熱門問題頁；8.15 補上熱門問題頁的預覽圖規格（標題換成問題、清單換成引用的條號）                                                                                                                                                                                                                                                                                     |
| 2026-12-03 | 8.5 新增「同上」標籤：連續引用同一條時，後面的標籤縮成淡色「同上」                                                                                                                                                                                                                                                                                                            |
| 2026-12-03 | 新增 8.3.1 回答操作列（複製回答、已停止回答、重新回答）與停止按鈕；錯誤訊息旁加「重試」                                                                                                                                                                                                                                                                                       |
| 2026-12-03 | 修正條號標籤的 class 黏在一起（`inline-blockcite-stamp`）：蓋章動畫之前沒有播，標籤也會在行尾斷成兩行；現在動畫會播，標籤不再斷行                                                                                                                                                                                                                                             |
| 2026-12-03 | 新增訊息進場動畫：問題泡泡右下滑入（`.message-enter-user`）、回答泡泡往上淡入（`.answer-enter`）、第一段文字淡入（`.answer-reveal`）；見第 7 節與 8.3                                                                                                                                                                                                                         |
| 2026-12-04 | 3D 小鵲照真鳥的行為加上動作：兩腳一起跳（先蹲、落地壓扁、尾巴彈簧）、一跳轉身、頭一頓一頓地轉與歪頭、待機小動作、起飛前先蹲；腳改成兩節 IK（腳踝往後彎、跳時收腳與捲腳趾、落地前伸腳張腳趾、換腳站、飛行時收腳）；造型加上五根長尾羽、黑頭罩、疊羽翅膀、樹枝陰影；動作加上尾羽散開、頭的跟隨、空中俯仰、理毛、受驚；待機時畫布只包住小鵲；修正面向左飛行時機頭上下相反（9.3） |
| 2026-12-04 | 3D 小鵲翅膀照實際比例加大（約是頭加身體的 0.74 倍）、順著背部收到尾巴根部上方；畫布範圍跟著加大（9.3）                                                                                                                                                                                                                                                                        |
| 2026-12-04 | 3D 小鵲翅膀改成手臂加 9 根飛羽，張開時像扇子散開（參考台灣藍鵲飛行照片）（9.3）                                                                                                                                                                                                                                                                                               |
| 2026-12-04 | 8.3.1 還沒出字就停止時，不留空白的回答泡泡，改成一行「已停止回答」（最後一則旁邊加「重新回答」）                                                                                                                                                                                                                                                                              |
| 2026-12-08 | 新增第四種資料來源色：勞動部最低工資公告用 Tailwind `emerald`（2.3），新增 `WageCard`（8.6）；綠色和其他來源色（嘴紅、sky、violet、amber、red）都分得開                                                                                                                                                                                                                       |
| 2026-12-08 | 8.16 熱門問題頁也顯示最低工資公告卡片（`WageCard`），產生說明補一句「金額依產生當天的勞動部公告」                                                                                                                                                                                                                                                                             |
| 2026-12-29 | 新增 8.17 首頁導覽（driver.js）：導覽框與按鈕改用網站 token；頁首加「導覽」入口（8.10），手機多一個指南針圖示按鈕                                                                                                                                                                                                                                                             |
| 2026-12-29 | 8.17 導覽第 3 步加上截圖示範動畫：聊天 → 截圖 → 上傳 → 整理成問題，一直重播；減少動態效果時是靜態圖                                                                                                                                                                                                                                                                           |
| 2026-12-29 | 8.17 導覽改成點擊引導：引導手指（點擊動作、水波、貼底時從右邊指）、示範題逐字打出、指示列改用 `primary` 系；截圖改成最後一步，點了打開選檔視窗                                                                                                                                                                                                                                |
| 2026-12-30 | 8.17 截圖示範改成測試圖片的通訊軟體樣式（藍灰底、白與綠泡泡、「老闆」「我」）；點「傳截圖」不開選檔視窗，改成下一步看示範；這一步導覽框加寬到 440px，聊天改成來回五句（字放大到 13px）、一輪 10 秒，最後浮出照實際樣子做的確認窗並示範按下「用這段文字提問」                                                                                                                  |
| 2026-12-31 | 8.3 新增「勞動部原文」回答：問到勞動部常見問答時直接顯示原文，本文上方加 sky 標示，操作列下方加「請小鵲依條文回答」次要按鈕                                                                                                                                                                                                                                                   |

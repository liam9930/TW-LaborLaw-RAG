# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## 溝通語言

一律使用繁體中文回覆使用者。

## 專案概要

台灣勞動法規 RAG 問答：使用者用口語提問，系統從勞動法規條文檢索相關條文，串流產生回答，**每一句都標註條號**，回答下方列出可點擊的引用條文卡片。完整規格見 @PLAN.md。

流程：同步腳本（歐噴 API → 切分 → embedding → Supabase）→ 提問時混合檢索（條號精確比對 + 關鍵字 + 向量，RRF 合併）→ `streamText` 串流回答 → 引用卡片。

技術棧：Next.js 16（App Router）、React 19、Tailwind CSS 4、Supabase Postgres + pgvector、Vercel AI SDK、Vitest、部署在 Vercel。

- 資料範圍：勞動基準法、勞工請假規則、最低工資法，以及 2026-11-30 加入的勞基法施行細則、性別平等工作法、勞工職業災害保險及保護法、勞工保險條例、就業保險法、勞工退休金條例（清單在 `lib/laws.ts`）；之後再擴充要先跟使用者確認
- 第二種資料來源（2026-11-30 加入，PLAN §8 第 9 步）：勞動部常見問答，存在 `mol_faqs` 表；原本約 30% 只當評測題目（held-out，`lib/mol-faq.ts` 的 `isHeldOut`），2026-12-31 起全部放進資料庫，`isHeldOut` 只用來分評測題組
- 第三種資料來源（2026-12-01 加入，PLAN §8 第 10 步）：勞動部函釋（勞動法令查詢系統），存在 `mol_interpretations` 表；只收勞基法、施行細則、勞工請假規則、最低工資法相關、沒有標「廢」的函釋（`lib/mol-interp.ts` 的 `INTERP_SOURCE_LAWS`），擴充前要先跟使用者確認
- 第四種資料來源（2026-12-08 加入，PLAN §8 第 14 步）：勞動部最低工資公告，人工整理在 `data/minimum-wage.json`（照勞動部「歷年最低工資/基本工資調整」頁面原文填寫，不爬網站）；每年 9–10 月勞動部公告後人工加一筆，`pnpm sync` 會在 11 月起還沒有下一年資料時印出提醒
- 不做：其他法規的函釋、判決、法律意見

## 開發進度

依 PLAN.md §8「進行順序與完成條件」依序進行（目前：第 1–15 步都已完成，第 16 步做法已決定，已部署到 https://tw-labor-law-rag.vercel.app （2026-12-02 起；舊網址 `-s7fr` 會轉過來）），不要跳步驟做後面的功能。完成一個項目就在 PLAN.md 打勾；一步的「完成條件」達成才進下一步。

§9 已決定：供應商用 Google Gemini（LLM 回答一律用 Gemini 3.8 Flash（2026-12-01 起；原本短問題用 3.5 Flash-Lite），截圖整理用 Flash-Lite；embedding 輸出維度 1536）。§9「待決定」裡的事項（中文關鍵字檢索方案、法規擴充範圍…）以及要更換已決定的模型，都要先跟使用者確認，不要自己決定後直接寫進程式。

## 常用指令

一律使用 pnpm（版本固定在 `package.json` 的 `packageManager`）。

- 開發：`pnpm dev`（http://localhost:4000）
- 建置 / 啟動：`pnpm build` / `pnpm start`（http://localhost:4001）
- Lint：`pnpm lint`（ESLint 9 flat config，`eslint-config-next` + `eslint-config-prettier`）
- 型別檢查：`pnpm typecheck`（即 `next typegen && tsc --noEmit`；`LayoutProps`、`PageProps` 這類全域型別由 Next 產生在 `.next/types`，CI 是全新環境，要先跑 `next typegen`）
- 格式化：`pnpm format`（寫入）／`pnpm format:check`（只檢查）；Prettier 設定在 `.prettierrc`（單引號、`printWidth` 200、`prettier-plugin-tailwindcss` 排序 class）
- CSS Lint：`pnpm lint:style`（Stylelint，設定在 `.stylelintrc.json`）
- 同步法規：`pnpm sync`（`scripts/sync-laws.ts`，用 tsx 執行，會讀 `.env.local`）／`pnpm sync --dry-run`（只比對，不呼叫 embedding、不寫資料庫）。會寫入遠端資料庫並花 Gemini 額度，正式執行前先跟使用者確認；同步時也會更新罰則對照表 `data/penalties.json`（只更新對照表：`pnpm penalties`，不連網、不花額度）；正式同步成功後在 `sync_runs` 寫一筆紀錄，說明頁「資料版本」與頁尾的「最後核對」日期由此而來（快取一小時），沒有修法時正式同步也不花額度
- 同步勞動部問答：`pnpm sync:faq`（`scripts/sync-mol-faq.ts`，抓勞動部網站、存原始頁面到 `data/raw/mol-faq/`、排除整頁專區與沒有答案的頁面；列表要湊滿網站上的「共 N 筆」才繼續，要刪除問答時要加 `--allow-delete`）／`pnpm sync:faq --dry-run`／`--cached`（用已下載的頁面）。會寫資料庫並花 embedding 額度，正式執行前先跟使用者確認
- 同步勞動部函釋：`pnpm sync:interp`（`scripts/sync-mol-interp.ts`，逐頁抓勞動法令查詢系統、每個請求間隔 1 秒，原始頁面存 `data/raw/mol-interp/`；條文與函釋清單每次重抓、函釋詳細頁用快取）／`--dry-run`／`--cached`。會寫資料庫並花 embedding 額度，正式執行前先跟使用者確認
- 資料庫型別：`pnpm exec supabase gen types typescript --remote > lib/database.types.ts`（每次套用 migration 後重新產生）
- 測試：`pnpm test`（Vitest 單元測試，不連資料庫；設定在 `vitest.config.mts`，測試檔放 `tests/**/*.test.ts`）／`pnpm test:watch`
- 評測：`pnpm eval`（`vitest.eval.config.mts`，跑 `eval/**/*.eval.ts`；連真實資料庫、會呼叫 Gemini 花額度，跟 `pnpm test` 分開）／`pnpm eval answers` 只跑回答評測，`EVAL_MODELS=<模型>` 只跑指定模型，`EVAL_LABEL=<名稱>` 讓檢索與回答評測的結果檔名加上這次改動的名稱（避免蓋掉前一次結果）；`EVAL_THINKING=<檔位> EVAL_MAX_OUTPUT_TOKENS=<上限>` 讓回答與 judge 評測改用指定的思考檔位與輸出上限（思考 token 算在上限內，調高檔位要一起調高上限；線上設定不受影響）；`pnpm eval judge` 是回答內容正確性評測（held-out 勞動部題目 84 題，回答後由評審模型對照勞動部官方答案評分，168 次 LLM 呼叫；`EVAL_JUDGE_ANSWERS=<結果檔>` 沿用之前的回答、只重新評審）；`pnpm eval faq-direct` 是直接顯示勞動部問答原文的門檻評測（PLAN §8 第 16 步，只跑問答檢索、不呼叫 LLM，題目向量有快取）；`pnpm eval rewrite`、`pnpm eval law-scoped`、`pnpm eval enrichment` 是檢索改善的試驗（都沒採用，PLAN §6.3），不帶篩選跑 `pnpm eval` 也會執行。執行前先跟使用者確認
- 評測題目：`pnpm eval:questions`（從勞動部常見問答重新產生 `eval/questions.json` 的勞動部題目，頁面快取在 `eval/.cache/`；`--offline` 只用快取，不連網）
- 熱門問題：`pnpm popular`（`scripts/generate-popular-answers.ts`，預先產生 `lib/popular.ts` 清單的回答到 `data/popular-answers.json`；`--only=<題目> --model=<候選模型>` 只重新產生一題）。會呼叫 LLM，執行前先跟使用者確認；產生後要讓使用者審閱回答，法規同步有變動時也要重新產生

- Supabase CLI（專案開發套件，用 `pnpm exec supabase` 執行，已 link 到遠端專案；沒有本機 Docker stack，所以指令都要加 `--remote`）：
  - 新增 migration：`pnpm exec supabase migration new <name>`
  - 預覽 / 套用：`pnpm exec supabase db push --remote --dry-run` → 跟使用者確認後再 `pnpm exec supabase db push --remote --yes`
  - 查看狀態：`pnpm exec supabase migration list --remote`

## 架構與約定

- **Next.js 16 有破壞性變更**：寫任何 Next 相關程式前，先讀 `node_modules/next/dist/docs/` 對應的文件，不要憑記憶寫。
  - `next.config.ts` 開了 `cacheComponents` 與 `partialPrefetching`：快取與動態資料的寫法以 `docs/01-app/01-getting-started/08-caching.md` 為準
  - Tailwind 透過 `@tailwindcss/postcss` 載入（設定在 `postcss.config.mjs`，照 Next 官方文件 `docs/01-app/01-getting-started/11-css.md`），入口是 [app/globals.css](app/globals.css)。2026-12-02 前用 `turbopack.rules` 掛 `@tailwindcss/turbopack` loader，dev 時改 CSS 常常沒有重新編譯，所以換掉，不要改回去
- TypeScript strict，禁止 `any`；路徑別名 `@/*` 指向專案根目錄
- 目錄結構（PLAN §7）：
  - `app/`：頁面與 Route Handler（`app/api/chat/route.ts`）、元件在 `app/components/`
  - `lib/`：歐噴 client、切分、embedding、檢索、prompt 組裝、Supabase client
  - `scripts/`：離線同步腳本；`supabase/migrations/`：schema、index、RPC function
  - `eval/`：評測集、評測程式與結果；`fixtures/`：歐噴原始資料範例
- Server / Client 分工：說明頁、熱門問題、頁尾用 Server Component；只有輸入框、對話區與引用卡片的互動是 Client Component（`'use client'`），不要把整頁變成 client
- 純邏輯（切分、條號解析、RRF 合併、prompt 組裝）放 `lib/`，不依賴 Next、資料庫或網路，每個函式都要有 Vitest 測試；切分邏輯用 `fixtures/` 的真實資料測
- 資料庫：
  - schema 變動一律寫 migration（`supabase/migrations/`），不在 dashboard 手動改
  - 檢索邏輯包成 Postgres function（`match_articles_vector`、`match_articles_keyword`），由 Route Handler 透過 Supabase RPC 呼叫
  - Postgres 預設的 `to_tsvector` 不會斷中文詞，關鍵字檢索先用 `pg_trgm`
  - 同步腳本要可重複執行（upsert），條文內容沒變就不重算 embedding；保留原始 JSON
- 切分：一條一個 chunk；`search_text` 前面加「法規名稱 + 條號 + 章節」；「（刪除）」的條文排除。例外：列在 `lib/chunk.ts` 的 `SPLIT_BY_CLAUSE` 的條文（目前只有勞基法第 2 條）依款切分，`content` 仍存整條、條號不變，新增項目要有評測數字佐證
- 檢索：條號精確比對（「第 X 條」「第 X-1 條」）的結果永遠排最前面；RRF 的 k 值與取幾條是可調參數，改動要用評測數字佐證
- 成本保護（PLAN §5.4）：`/api/chat`、`/api/screenshot` 依 IP 限流、全站每日 LLM 上限、回答快取（`lib/cost-guard.ts`）；快取鍵包含送進 prompt 的全部來源，改動判斷方式要維持「來源不同就不命中」

## 設計系統

- 任何設計相關的改動（顏色、字體、間距、元件樣式、小鵲、動畫、新頁面）先讀 [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md)，照裡面的 token 與元件規格做；元件裡不寫 hex、不用 Tailwind 內建色票表示品牌色
- 做了文件沒寫的設計決定，或改了 `app/globals.css` 的 token，要在同一個 PR 更新 docs/DESIGN_SYSTEM.md（含最後的變更紀錄）

## RAG 硬規則（不可違反）

- System prompt 必須要求：只根據提供的條文回答、每一句標條號（例如「（勞基法第 32 條）」）；條文沒寫的就回「依現有條文查不到」，不得推測
- 檢索結果為空或分數全部過低時，直接回覆查不到，**不呼叫 LLM**
- 引用卡片與原文連結只能由檢索結果產生（透過 AI SDK 的 data/metadata 送到前端），不讓 LLM 產生連結或卡片內容
- 回答中的條號要經過引用檢查（`lib/citations.ts`）：不在這一輪檢索結果裡的條號標示為「無法驗證」，不做成可點的標籤
- 條文卡片上的勞動部說明連結只能來自人工整理的 `data/official-links.json`，只顯示連結
- 勞動部常見問答的內容只能來自 `pnpm sync:faq` 同步進 `mol_faqs` 的資料；送進 LLM 時和條文分開，用這一輪的代號標註（「（勞動部問答 A）」），不能寫成「法律規定」，和條文不一致時以條文為準；代號一樣要經過引用檢查（`lib/faq.ts` 的 `findFaqCitations`），問答卡片只由檢索結果產生、連到勞動部原頁面
- 例外：直接顯示勞動部問答原文（2026-12-31 使用者決定，PLAN §8 第 16 步，`lib/faq-direct.ts`）。只有對話第一題、整句向量的第一名相似度 ≥ 0.80 而且領先第二名 0.02 時才不呼叫 LLM，回覆是 `mol_faqs` 的原文（不改寫、不摘要），開頭標明「是勞動部的說明，不是法律條文」並帶問答代號；卡片是官方答案引用的現行條文（從資料庫取）；引用的法規在問答更新後修正過時加一行提醒。門檻改動要有 `pnpm eval faq-direct` 的數字佐證
- 勞動部函釋的內容只能來自 `pnpm sync:interp` 同步進 `mol_interpretations` 的資料（已廢止的不收）；送進 LLM 時和條文、問答分開，用這一輪的代號標註（「（勞動部函釋 A）」），寫成「勞動部函釋認為」，不能寫成「法律規定」，和條文不一致時以條文為準；代號要經過引用檢查（`lib/interp.ts` 的 `findInterpCitations`），函釋卡片只由檢索結果產生，附發文字號、日期，連到勞動法令查詢系統
- 勞動部最低工資公告的金額只能來自 `data/minimum-wage.json`（`lib/minimum-wage.ts` 驗證格式）；問題提到最低工資、基本工資、最低薪資，或檢索到最低工資法、勞基法第 21 條時才帶出（「時薪」「月薪」不算），只送現在生效與已公告未生效的兩筆，條文查不到時不單靠公告回答；送進 LLM 時和其他來源分開，用這一輪的代號標註（「（勞動部公告 A）」），要寫出生效日，不能寫成「法律規定」；代號要經過引用檢查（`findWageCitations`），公告卡片只由這份資料產生、連到勞動部頁面
- 頁尾固定顯示資料來源（歐噴資料庫 data.openfun.tw／法務部、勞動部常見問答、勞動部勞動法令查詢系統與其授權條款、勞動部歷年最低工資頁面）與「依中華民國（臺灣）現行法條本文、勞動部常見問答、部分勞動部函釋與勞動部最低工資公告，非法律意見；不適用其他國家或地區」

## 評測

- 評測集在 `eval/questions.json`（「問題 → 預期條號」，格式 `"勞動基準法:42"`），題型涵蓋口語、精確條號、專有名詞、刻意查不到的問題；勞動部問答放進資料庫後，回答評測只用自擬題與 held-out 的勞動部題目（2026-12-31 起 held-out 也在資料庫，結果代表「問到勞動部問答時答得完不完整」，不再代表沒看過的問題）（`EVAL_FAQ=off` 跑不送問答的對照組，`EVAL_WAGE=off` 跑不送最低工資公告的對照組）
- 出題要有根據（PLAN §6.2）：勞動部常見問答的預期條號取自勞動部答案引用的條號，每題記錄來源網址；自擬題標 `source: self`
- 評測直接呼叫檢索函式（不經過 LLM），算 Recall@5、Recall@8、MRR，結果寫入 `eval/results/<日期>-<設定>.json`
- 改到切分、檢索、RRF 參數或 embedding 模型時，要重跑 `pnpm eval` 並跟前一次結果比較

## 環境變數與機密

- 金鑰只放 `.env.local`：`OPENFUN_TOKEN`、`SUPABASE_URL`、`SUPABASE_SECRET_KEY`（新版 `sb_secret_` 開頭，不用舊的 service role key）、`GOOGLE_GENERATIVE_AI_API_KEY`（已被 `.gitignore` 的 `.env*` 排除），不可 commit、不可寫進程式或 log
- `SUPABASE_SECRET_KEY` 只能在 server 端（Route Handler、scripts）使用，不可加 `NEXT_PUBLIC_` 前綴；瀏覽器不直接連 Supabase，所以不需要 publishable key

## 完成標準

修改後依序跑 `pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm format:check`、`pnpm lint:style`，全部通過才算完成。這也是 CI（`.github/workflows/ci.yml`）檢查的項目。

## Git 與 commit 規範

- Husky hook：pre-commit 跑 lint-staged（Prettier 格式化 + Stylelint），commit-msg 跑 commitlint；不要用 `--no-verify` 跳過
- Commit 訊息遵循 `commitlint.config.mjs`（Conventional Commits）：
  - 格式：`type(scope): subject`，subject 用英文小寫、不加句號、最多 50 字元；header 最多 72 字元，body 每行最多 72 字元
  - type：`feat`、`fix`、`docs`、`style`、`refactor`、`test`、`chore`
  - scope：`chat`、`retrieval`、`ingest`、`db`、`prompt`、`ui`、`eval`、`plan`、`deps`、`ci`

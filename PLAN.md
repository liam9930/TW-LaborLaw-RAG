# 台灣勞動法規 RAG 問答：實作計畫

## 1. 目標

讓使用者用口語提問（例如「老闆要我加班可以拒絕嗎」），系統從勞動法規條文中檢索相關條文，以串流方式產生回答，**每一句都標註條號**，並在回答下方列出可點擊的引用條文卡片。

- **資料範圍**：勞動基準法起步，之後再擴充其他勞動法規（勞基法施行細則、性別平等工作法、勞工保險條例等）。
- **不做的事**：不收錄勞動部函釋與判決，也不提供法律意見。

## 2. 技術選型

| 層         | 技術                                                             |
| ---------- | ---------------------------------------------------------------- |
| 框架       | Next.js 16（App Router），pnpm                                   |
| UI         | React 19 + Tailwind CSS 4                                        |
| 資料庫     | Supabase Postgres + pgvector                                     |
| 關鍵字檢索 | Postgres 全文搜尋 / `pg_trgm`（見 §5.2，中文需要特別處理）       |
| LLM 串流   | Vercel AI SDK `streamText`                                       |
| 資料來源   | 歐噴資料庫（data.openfun.tw）`LawArticles`／法務部全國法規資料庫 |
| 測試       | Vitest（單元測試 + 檢索評測）                                    |
| 部署       | Vercel                                                           |

> 注意：本專案的 Next.js 版本有破壞性變更，寫程式前先查 `node_modules/next/dist/docs/`（見 `AGENTS.md`）。

## 3. 架構

```
┌─────────────── 離線（同步腳本）───────────────┐
│ 歐噴 API ─► 擷取條文 ─► 切分 ─► 產生 embedding ─► Supabase (law_articles) │
└──────────────────────────────────────────────┘

┌─────────────── 線上（每次提問）───────────────┐
│ 使用者提問                                      │
│   └► POST /api/chat (Route Handler)             │
│        ├─ 條號精確比對（「第 42 條」）            │
│        ├─ 關鍵字檢索（全文 / trigram）            │
│        ├─ 向量檢索（pgvector）                    │
│        └─ 合併排序（RRF）→ 取前 5–8 條            │
│   └► streamText（system prompt + 條文）          │
│   └► 串流回答 + 引用條文卡片                      │
└──────────────────────────────────────────────┘
```

### 頁面分工

- **Server Component**：說明頁、熱門問題列表、頁尾。
- **Client Component**：只有輸入框和對話區，以及引用卡片的互動。

## 4. 資料模型（草案）

實際欄位要等第 1 步確認 `LawArticles` 的格式後再定案。

```sql
create extension if not exists vector;
create extension if not exists pg_trgm;

create table law_articles (
  id            bigserial primary key,
  law_name      text not null,          -- 勞動基準法
  law_code      text,                   -- 法規代碼（法務部 pcode）
  article_no    text not null,          -- "42"、"10-1"
  chapter       text,                   -- 章節名稱
  content       text not null,          -- 條文本文
  search_text   text not null,          -- 法規名 + 條號 + 章節 + 本文，用於 embedding 與關鍵字檢索
  source_url    text not null,          -- 法務部原文連結
  effective_at  date,                   -- 修正／施行日期
  embedding     vector(1536),           -- 維度依 embedding 模型調整
  updated_at    timestamptz default now(),
  unique (law_code, article_no)
);

create index on law_articles using hnsw (embedding vector_cosine_ops);
create index on law_articles using gin (search_text gin_trgm_ops);
```

檢索邏輯包成 Postgres function（`match_articles_vector`、`match_articles_keyword`），由 Route Handler 透過 Supabase RPC 呼叫。

## 5. 各模組設計

### 5.1 切分（chunking）

- **基本單位是「一條」**。勞基法條文大多不長，一條一個 chunk 最自然，引用時也能直接對應條號。
- 每個 chunk 的 `search_text` 前面加上「法規名稱 + 條號 + 章節」，讓向量也帶有上下文。
- 特別長的條文（項、款很多）之後可以再評估是否依「項」切分，但仍保留原條號，用評測數字來決定。
- 刪除的條文（「（刪除）」）直接排除。

### 5.2 混合檢索

只靠向量檢索時，使用者輸入「第 42 條」或「特休」這類精確字眼反而容易比對不準，因此三路並行：

1. **條號精確比對**：用正則抓出「第 X 條」或「第 X-1 條」，直接查詢，並且排在最前面。
2. **關鍵字檢索**：Postgres 預設的 `to_tsvector` 不會斷中文詞，所以要擇一處理：
   - `pg_trgm` 相似度（最簡單，Supabase 內建）；
   - 或在應用層先斷詞再查詢；
   - 或改用 Supabase 支援的 `pgroonga` 擴充。
     先用 `pg_trgm` 跑出基準，再用評測決定要不要換。
3. **向量檢索**：pgvector 餘弦相似度。

**合併**：用 Reciprocal Rank Fusion（`score = Σ 1 / (k + rank)`，k 先設 60）合併結果，取前 5 到 8 條。k 值和取幾條都當成可調參數，交給評測決定。

### 5.3 LLM 回答

- `POST /api/chat`：先檢索，再呼叫 `streamText` 回傳串流。
- 引用條文清單透過 AI SDK 的 data/metadata 一起送到前端，用來畫卡片，不要讓 LLM 自己產生連結。
- **System prompt 的兩條硬規則**：
  1. 只能根據下方提供的條文回答，每一句都要標出條號，例如「（勞基法第 32 條）」。
  2. 條文中沒有寫的，就直接說「依現有條文查不到」，不得推測。
- 條文用明確的格式放進 prompt，例如 `[勞動基準法 第32條] ...本文...`，方便模型引用。
- 檢索結果為空或分數全部過低時，直接回覆查不到，不呼叫 LLM。

### 5.4 Token 成本控制

原則是以省 token 為優先：每次只送檢索到的條文，不把整部法規放進 prompt。初步估算整部勞基法一次要送 2–4 萬 token，只送 5–8 條約 1–3 千 token。實際數字等第 1 步拿到 fixture 後再實測。

- **只送相關條文**：送進 prompt 的條數，就是 RRF 取前幾條的那個參數。這個數字由評測決定，條數夠用就不要再加。
- **能不呼叫 LLM 就不呼叫**：
  - 輸入只有條號時（例如「第 42 條」「勞基法 42」），直接回傳條文原文和卡片，不經過 LLM。如果還帶有問題（例如「第 42 條是什麼意思」），照常走 LLM。
  - 檢索結果為空或分數全部過低時，直接回覆查不到（見 §5.3）。
  - 熱門問題的回答預先產生並快取，不必每次重新呼叫 LLM。
- **控制對話歷史**：多輪對話只保留最近 N 輪（N 先設 3，之後可調）。舊回合用過的條文不重送，每一輪重新檢索，prompt 裡只放這一輪的條文。
- **控制輸出**：system prompt 要求回答精簡，並設定合理的輸出長度上限。模型如果有思考深度或推理強度設定，先用低檔位，品質不夠再調高。
- **記錄用量**：每次呼叫都記錄 input / output token 數（AI SDK 回傳的 usage），只寫進 server log，不記錄使用者的問題內容。之後調整任何參數，都用這個數字比較前後差異。
- **Prompt caching**：走檢索路線時，system prompt 太短，達不到最低快取長度，先不使用。之後 prompt 變長再評估。

### 5.5 呈現

- 回答下方列出引用條文卡片，顯示法規名、條號和本文摘要，點擊後在新分頁開啟法務部原文。
- 回答中的條號標註可以連到對應的卡片（加分項）。
- 頁尾固定顯示兩行：
  - 資料來源：歐噴資料庫（data.openfun.tw）／法務部
  - 僅依法條本文，不含勞動部函釋，非法律意見

## 6. 檢索評測（重點加分項）

- 建立 `eval/questions.json`，收錄 30 到 50 組「問題 → 預期條號」：

  ```json
  [
    { "q": "老闆要我加班可以拒絕嗎", "expected": ["勞動基準法:32", "勞動基準法:42"] },
    { "q": "特休有幾天", "expected": ["勞動基準法:38"] },
    { "q": "第 42 條", "expected": ["勞動基準法:42"] }
  ]
  ```

- 題型要涵蓋：**口語問題**、**精確條號**、**專有名詞**（特休、資遣費、預告期間）、**刻意查不到的問題**（例如詢問函釋內容）。
- 用 Vitest 撰寫 `eval/retrieval.eval.ts`，直接呼叫檢索函式（不經過 LLM），計算：
  - **Recall@5 / Recall@8**：預期條號有沒有出現在前 N 名
  - **MRR**：第一個正確條文的平均排名倒數
- 每次執行都輸出一張表，並將結果寫入 `eval/results/<日期>-<設定>.json`，方便比較不同版本：

  | 設定                  | Recall@5 | Recall@8 | MRR |
  | --------------------- | -------- | -------- | --- |
  | 純向量                | ?        | ?        | ?   |
  | 向量 + trigram（RRF） | ?        | ?        | ?   |
  | + 條號精確比對        | ?        | ?        | ?   |

- 評測要連真實資料庫，跟一般單元測試分開執行（`pnpm eval`），不放進每次的 `pnpm test`。
- （選做）回答品質評測：檢查回答中引用的條號都在檢索結果之內，以偵測幻覺引用。

## 7. 目錄結構（預計）

```
app/
  page.tsx                 # 首頁（Server）：說明 + 熱門問題
  about/page.tsx           # 說明頁（Server）
  api/chat/route.ts        # 檢索 + streamText
  components/
    Chat.tsx               # 'use client'：輸入框 + 對話區
    CitationCard.tsx
    Footer.tsx
lib/
  openfun.ts               # 歐噴 API client
  chunk.ts                 # 切分
  embed.ts                 # embedding
  retrieve.ts              # 混合檢索 + RRF
  prompt.ts                # system prompt 組裝
  supabase.ts
scripts/
  sync-laws.ts             # 抓資料 → 切分 → embedding → upsert
supabase/migrations/       # schema、index、RPC function
eval/
  questions.json
  retrieval.eval.ts
  results/
tests/                     # chunk、RRF、條號解析等單元測試
```

## 8. 進行順序與完成條件

### 第 1 步：取得資料、確認格式

- [ ] 申請歐噴 API token，放入 `.env.local`
- [ ] 抓一筆勞基法資料，存成 `fixtures/` 範例
- [ ] 記錄 `LawArticles` 的實際欄位（條號格式、章節、刪除條文、原文連結的取得方式）
- **完成條件**：根據實際格式定案 §4 的 schema

### 第 2 步：切分與同步

- [ ] 實作 `chunk.ts` 並寫單元測試（用 fixture 測試）
- [ ] 撰寫 migration，建立資料表和索引
- [ ] 實作 `sync-laws.ts`：可重複執行（upsert），內容沒變就不重算 embedding
- **完成條件**：勞基法全部條文都進了 Supabase，筆數和原始資料一致

### 第 3 步：純向量檢索，打通端到端

- [ ] 建立向量檢索 RPC
- [ ] 實作 `/api/chat` 和 `streamText`，套用 system prompt 的兩條規則
- [ ] 完成最簡單的對話 UI
- [ ] 記錄每次呼叫的 input / output token 數（§5.4）
- [ ] 只輸入條號時直接回傳條文，不呼叫 LLM（§5.4）
- **完成條件**：本機提問能收到串流回答，而且回答中有標註條號；log 能看到每次的 token 用量

### 第 4 步：混合檢索與評測

- [ ] 先建立評測集，**用純向量跑出基準數字**
- [ ] 加入條號精確比對和 trigram 關鍵字檢索，再用 RRF 合併
- [ ] 每次調整後都重跑評測並記錄
- **完成條件**：有一張「前後比較表」，混合檢索的 Recall@5 明顯高於純向量

### 第 5 步：引用卡片、出處標註、部署

- [ ] 引用卡片和法務部原文連結
- [ ] 頁尾的資料來源和免責聲明
- [ ] 熱門問題和說明頁（熱門問題的回答預先產生並快取，見 §5.4）
- [ ] 多輪對話只保留最近 N 輪（§5.4）
- [ ] 部署到 Vercel，在環境變數中設定 Supabase 和 LLM 的金鑰
- **完成條件**：線上網址可以使用，README 附上架構說明和評測結果

## 9. 待決定事項

- **Embedding 模型**：必須支援中文，維度會影響 schema。候選有 OpenAI `text-embedding-3-small`、Voyage 或 Cohere 的多語模型。
- **LLM 供應商與模型**：AI SDK 支援多家供應商，需要考量成本、中文品質和速度。比較成本時看「每次提問的總花費」：輸出的單價通常是輸入的數倍，所以要把輸出單價一起算進去。
- **中文關鍵字檢索方案**：`pg_trgm`、應用層斷詞或 `pgroonga`，由評測決定。
- **法規擴充範圍**：勞基法之後要加入哪些法規。
- **條文版本**：是否保留修法前的舊條文（初版只保留現行條文）。

## 10. 風險

| 風險                    | 對策                                                           |
| ----------------------- | -------------------------------------------------------------- |
| 中文全文搜尋效果差      | 先用 trigram 和條號精確比對，用評測數字判斷是否升級            |
| LLM 引用不存在的條號    | 前端只根據檢索結果畫卡片，並在評測中檢查引用是否落在檢索結果內 |
| 歐噴 API 限流或格式變動 | 同步腳本保留原始 JSON，並以 fixture 測試切分邏輯               |
| 法規修正導致資料過時    | 記錄 `effective_at` 和 `updated_at`，同步腳本可以定期重跑      |
| Token 成本失控          | 只送檢索到的條文、限制對話輪數，並記錄每次用量（見 §5.4）      |

# 台灣勞動法規 RAG 問答：實作計畫

## 1. 目標

讓使用者用口語提問（例如「老闆要我加班可以拒絕嗎」），系統從勞動法規條文中檢索相關條文，以串流方式產生回答，**每一句都標註條號**，並在回答下方列出可點擊的引用條文卡片。

- **資料範圍**：第一批收錄勞動基準法（`N0030001`）和勞工請假規則（`N0030006`），之後再擴充其他勞動法規（勞基法施行細則、性別平等工作法、勞工保險條例等）。
  - 勞工請假規則要一起收，因為勞基法第 43 條把請假的細節交給這部規則。例如「病假請太多被影響考績合不合法」，答案在勞工請假規則第 9-1 條，只收勞基法會答不出來。
- **不做的事**：不收錄勞動部函釋與判決，也不提供法律意見。
  - 原因：函釋與判決沒有穩定的結構化資料來源（函釋常被停止適用或取代），識別方式（字號、案號）也無法套用條號引用檢查；判決只拘束個案，混入回答容易被講成通則，接近法律意見。
  - 代價：實務細節常寫在函釋裡，這類問題會回「查不到」；補救方式是 `data/official-links.json` 的勞動部說明連結（只顯示連結）。

## 2. 技術選型

| 層         | 技術                                                             |
| ---------- | ---------------------------------------------------------------- |
| 框架       | Next.js 16（App Router），pnpm                                   |
| UI         | React 19 + Tailwind CSS 4                                        |
| 資料庫     | Supabase Postgres + pgvector                                     |
| 關鍵字檢索 | Postgres 全文搜尋 / `pg_trgm`（見 §5.2，中文需要特別處理）       |
| LLM 串流   | Vercel AI SDK `streamText` + `@ai-sdk/google`（Gemini，見 §9）   |
| Embedding  | Gemini embedding，輸出維度 1536（見 §9）                         |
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

## 4. 資料模型

### 4.1 資料來源格式（第 1 步實測，2026-11-25）

- **API**：`GET https://data.openfun.tw/api/v1/datasets/tw.gov.moj~ref~law/records?LawID=N0030001`，header 帶 `Authorization: Bearer $OPENFUN_TOKEN`。
  - 資料集是「全國法規資料庫-中文法規」（`tw.gov.moj~ref~law`）。首頁列的 `tw.openfun~ref~tw-central-law`（中央機關法規）用目前的 token 會回 403，不使用。
  - `LawID` 是 keyword 欄位，可以直接精確比對；也可以用 `q=勞動基準法` 全文搜尋，但會同時回傳施行細則等相關法規。
  - 每頁最多 100 筆。官方文件沒有寫限流規則。
- **範例資料**：`fixtures/openfun-moj-law-N0030001.json`（勞動基準法）、`fixtures/openfun-moj-law-N0030002.json`（勞動基準法施行細則，含刪除條文）、`fixtures/openfun-moj-law-N0030006.json`（勞工請假規則，沒有章），都是 API 原始回應。
- **一筆法規的欄位**：`LawID`（法規代碼，即 pcode）、`LawName`、`LawLevel`（法律／命令）、`LawURL`、`LawCategory`、`LawModifiedDate`（字串 `YYYYMMDD`）、`LawEffectiveDate`、`LawAbandonNote`（廢止註記）、`LawHasEngVersion`（字串 `Y`／`N`，不是布林值）、`EngLawName`、`LawHistories`（沿革，純文字）、`LawForeword`、`LawAttachements`、`LawArticles`。
- **`LawArticles` 是一整段純文字**，不是陣列，要自己切：
  - 條與條、章標題之間用 `\n` 分隔；同一條裡的項、款之間用 `\r\n` 分隔。所以切條時要用「前面不是 `\r` 的 `\n`」來切（正則 `(?<!\r)\n`）。
  - 條文開頭固定是 `第 {條號} 條 `（前後各一個半形空白），條號是阿拉伯數字，例如 `第 32 條`、`第 32-1 條`。
  - 章標題是 `   第 一 章 總則`（前面 3 個空白，章次用國字）。勞基法只有「章」，沒有「節」；其他法規可能有「節」，擴充時要再確認。
  - 刪除的條文寫成 `第 8 條 （刪除）`（全形括號）。勞基法本身目前沒有刪除條文，施行細則有 7 條。
  - 結尾有一個空字串，切完要過濾掉。
- **勞基法實測數字**：12 章、98 條（第 1–86 條，加上 12 條 `-1`／`-2` 條號），`LawArticles` 共 15,550 字，平均一條約 160 字，最長的第 56 條約 700 字、13 項以內。最後異動日期 2024-07-31。
- **單條原文連結**：`https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode={LawID}&flno={條號}`，`flno` 直接用 `32-1` 這種格式，已實測可以開啟。

### 4.2 資料表

依 §4.1 的實際格式定案。向量維度固定為 1536（見 §9 Embedding 模型）。

```sql
create extension if not exists vector;
create extension if not exists pg_trgm;

create table law_articles (
  id            bigserial primary key,
  law_name      text not null,          -- LawName，例如「勞動基準法」
  law_code      text not null,          -- LawID（法務部 pcode），例如 "N0030001"
  article_no    text not null,          -- "42"、"10-1"
  article_order int  not null,          -- 在原文中的順序，排序用（"10-1" 排在 "10" 和 "11" 之間）
  chapter       text,                   -- 章名，例如「第 四 章 工作時間、休息、休假」
  content       text not null,          -- 條文本文（不含「第 X 條」開頭），項之間保留換行
  content_hash  text not null,          -- 本文雜湊值，內容沒變就不重算 embedding
  search_text   text not null,          -- 法規名 + 條號 + 章名 + 本文，用於 embedding 與關鍵字檢索
  source_url    text not null,          -- 單條原文連結（LawSingle.aspx?pcode=...&flno=...）
  law_modified_at date,                 -- LawModifiedDate（整部法規的最後異動日期）
  embedding     vector(1536),           -- Gemini embedding，指定輸出維度 1536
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
- 收錄不只一部法規，所以條號標註要帶法規名稱，例如「（勞基法第 32 條）」「（勞工請假規則第 9-1 條）」。
- 檢索結果為空或分數全部過低時，直接回覆查不到，不呼叫 LLM。
- **引用檢查（必做）**：回答產生後，用程式解析回答裡所有的條號標註，跟這一輪的檢索結果比對。
  - 寫成 `lib/citations.ts` 的純函式，並寫 Vitest 測試。要處理法規簡稱，例如「勞基法」對應到「勞動基準法」。
  - 不在檢索結果裡的條號，前端標示為「無法驗證」，不做成可點的標籤，也不畫卡片。
  - 這一步不花 token，可以直接抓到「引用不存在或沒提供的條號」這類幻覺。

### 5.4 Token 成本控制

原則是以省 token 為優先：每次只送檢索到的條文，不把整部法規放進 prompt。實測整部勞基法 `LawArticles` 有 15,550 字，平均一條約 160 字，所以只送 5–8 條大約是 800–1,300 字，約為整部的 1/12 到 1/20。實際 token 數依模型的 tokenizer 而定，第 3 步接上 LLM 後再從用量紀錄確認。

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
- 回答中的條號標註可以連到對應的卡片（加分項）。只有通過引用檢查（§5.3）的條號才能點。
- **勞動部說明連結**：卡片上除了法務部原文，另外顯示相關的勞動部說明頁面（例如 Q&A），讓使用者看白話的官方解釋。
  - 連結來自人工整理的 `data/official-links.json`，格式是「條號 → 頁面標題、網址、確認日期」，每個網址都要人工確認可以開啟。
  - **只顯示連結，不把勞動部頁面的內容送進 LLM**。回答仍然只根據法條本文，頁尾聲明不用改。
  - 已確認的第一筆（第 5 步建立對照表時放進去）：
    - 對應條文：`勞工請假規則:9-1`、`勞工請假規則:9`
    - 標題：《勞工請假規則》部分條文修正相關問答Q&A
    - 網址：https://www.mol.gov.tw/1607/28162/28166/28218/86988/87100/post
    - 頁面更新日期 2025-12-16，2026-11-25 確認可以開啟
  - 對照表裡沒有的條文，就不顯示這個連結。同一個機制之後可以延伸到申訴管道（1955 專線、各縣市勞工局）。
- 頁尾固定顯示兩行：
  - 資料來源：歐噴資料庫（data.openfun.tw）／法務部
  - 僅依法條本文，不含勞動部函釋，非法律意見

## 6. 檢索評測（重點加分項）

- 建立 `eval/questions.json`，收錄 30 到 50 組「問題 → 預期條號」：

  ```json
  [
    { "q": "老闆要我加班可以拒絕嗎", "expected": ["勞動基準法:32", "勞動基準法:42"] },
    { "q": "特休有幾天", "expected": ["勞動基準法:38"] },
    { "q": "第 42 條", "expected": ["勞動基準法:42"] },
    { "q": "公司說我病假請太多要影響考績，這樣合法嗎", "expected": ["勞工請假規則:9-1"] },
    { "q": "請病假會被扣全勤獎金嗎", "expected": ["勞工請假規則:9"] }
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

### 6.1 回答品質評測

檢索評測不經過 LLM；這一節評的是 LLM 產生的回答，也用來比較候選模型（§9）。

- 用 10–15 題固定題目（從 `eval/questions.json` 挑，要包含刻意查不到的題目），寫成 `eval/answers.eval.ts`，一樣用 `pnpm eval` 執行。會呼叫 LLM，所以要花 token，不在每次改動時都跑。
- 追蹤三個數字：
  - **引用正確率**：回答裡的條號都在檢索結果內的比例，直接用 `lib/citations.ts` 計算。
  - **拒答正確率**：刻意查不到的題目有沒有回「依現有條文查不到」。
  - **內容正確性**：條號對、但內容講錯的情況程式抓不到，先人工抽查並記錄。之後再評估要不要讓另一個模型當評審（會多花 token）。
- 結果一樣寫進 `eval/results/`，README 引用這些數字，說明「怎麼降低幻覺、還剩哪些限制」，不宣稱「沒有幻覺」。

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
  citations.ts             # 解析回答中的條號，跟檢索結果比對（引用檢查）
  supabase.ts
data/
  official-links.json      # 人工整理的勞動部說明連結（條號 → 標題、網址、確認日期）
scripts/
  sync-laws.ts             # 抓資料 → 切分 → embedding → upsert
supabase/migrations/       # schema、index、RPC function
eval/
  questions.json
  retrieval.eval.ts
  answers.eval.ts          # 回答品質評測（§6.1）
  results/
tests/                     # chunk、RRF、條號解析等單元測試
```

## 8. 進行順序與完成條件

### 第 1 步：取得資料、確認格式

- [x] 申請歐噴 API token，放入 `.env.local`（變數名 `OPENFUN_TOKEN`）
- [x] 抓一筆勞基法資料，存成 `fixtures/` 範例
- [x] 記錄 `LawArticles` 的實際欄位（條號格式、章節、刪除條文、原文連結的取得方式），見 §4.1
- **完成條件**：根據實際格式定案 §4 的 schema（已定案，見 §4.2）✅

### 第 2 步：切分與同步

- [x] 實作 `chunk.ts` 並寫單元測試（用 fixture 測試）：`lib/chunk.ts`、`lib/law-record.ts`，測試在 `tests/`
- [ ] 撰寫 migration，建立資料表和索引
- [ ] 實作 `sync-laws.ts`：可重複執行（upsert），內容沒變就不重算 embedding
- **完成條件**：勞基法和勞工請假規則的全部條文都進了 Supabase（刪除的條文除外），筆數和原始資料一致

### 第 3 步：純向量檢索，打通端到端

- [ ] 建立向量檢索 RPC
- [ ] 實作 `/api/chat` 和 `streamText`，套用 system prompt 的兩條規則
- [ ] 完成最簡單的對話 UI
- [ ] 記錄每次呼叫的 input / output token 數（§5.4）
- [ ] 只輸入條號時直接回傳條文，不呼叫 LLM（§5.4）
- [ ] 實作引用檢查 `lib/citations.ts` 和測試（§5.3）
- [ ] 建立回答品質評測，比較 Gemini 3.5 Flash-Lite 和 3.8 Flash（§6.1）
- **完成條件**：本機提問能收到串流回答，而且回答中有標註條號；log 能看到每次的 token 用量；回答評測有第一版數字

### 第 4 步：混合檢索與評測

- [ ] 先建立評測集，**用純向量跑出基準數字**
- [ ] 加入條號精確比對和 trigram 關鍵字檢索，再用 RRF 合併
- [ ] 每次調整後都重跑評測並記錄
- **完成條件**：有一張「前後比較表」，混合檢索的 Recall@5 明顯高於純向量

### 第 5 步：引用卡片、出處標註、部署

- [ ] 引用卡片和法務部原文連結
- [ ] 勞動部說明連結：建立 `data/official-links.json`，先整理請假、加班、特休等常見條文（§5.5）
- [ ] 頁尾的資料來源和免責聲明
- [ ] 熱門問題和說明頁（熱門問題的回答預先產生並快取，見 §5.4）
- [ ] 多輪對話只保留最近 N 輪（§5.4）
- [ ] 部署到 Vercel，在環境變數中設定 Supabase 和 LLM 的金鑰
- **完成條件**：線上網址可以使用，README 附上架構說明和評測結果

## 9. 決定與待決定事項

### 已決定（2026-11-25）

- **供應商：Google Gemini**。LLM 和 embedding 用同一個帳號，開發期間可以用免費額度。金鑰放在 `.env.local`，Vercel AI SDK 透過 `@ai-sdk/google` 呼叫。
- **Embedding 模型：Gemini embedding，輸出維度固定 1536**。
  - 不用預設維度，因為 pgvector `vector` 型別的 HNSW 索引上限是 2,000 維。1536 也跟 OpenAI `text-embedding-3-small` 相同，以後換模型不必改 schema，只要重算向量。
  - 用 Gemini Embedding 2 還是 `gemini-embedding-001`，第 4 步用評測比較後再定。換模型只要重算一百多條，成本很低。
- **第一批法規**：勞動基準法 + 勞工請假規則（見 §1）。
- **LLM：先用 Gemini 3.5 Flash-Lite**，品質不夠再換 Gemini 3.8 Flash。
  - 第 3 步接上後，用 10–15 題的小型回答評測比較候選模型：引用的條號是否都在檢索結果內、刻意查不到的題目有沒有回「查不到」，再加上每次成本。
  - 比較成本時看「每次提問的總花費」：輸出的單價是輸入的數倍，思考的 token 也按輸出計費。

### 上線前要確認

- 免費額度的速率限制（官方 rate limits 頁），以及免費方案是否會用送出的內容改善產品（官方 billing 頁與條款）。如果會，上線時改用付費方案。

### 待決定

- **中文關鍵字檢索方案**：`pg_trgm`、應用層斷詞或 `pgroonga`，由評測決定。
- **法規擴充範圍**：第一批之後要加入哪些法規（候選：勞基法施行細則、性別平等工作法、職業安全衛生法、勞工保險條例）。
- **條文版本**：是否保留修法前的舊條文（初版只保留現行條文）。

## 10. 風險

| 風險                    | 對策                                                                                                     |
| ----------------------- | -------------------------------------------------------------------------------------------------------- |
| 中文全文搜尋效果差      | 先用 trigram 和條號精確比對，用評測數字判斷是否升級                                                      |
| LLM 引用不存在的條號    | 引用檢查（§5.3）把不在檢索結果裡的條號標成「無法驗證」，卡片只根據檢索結果畫，並用回答評測追蹤引用正確率 |
| 條號正確但內容講錯      | 程式抓不到；條號可點開核對原文，回答評測人工抽查，README 列為已知限制                                    |
| 歐噴 API 限流或格式變動 | 同步腳本保留原始 JSON，並以 fixture 測試切分邏輯                                                         |
| 法規修正導致資料過時    | 記錄 `effective_at` 和 `updated_at`，同步腳本可以定期重跑                                                |
| Token 成本失控          | 只送檢索到的條文、限制對話輪數，並記錄每次用量（見 §5.4）                                                |

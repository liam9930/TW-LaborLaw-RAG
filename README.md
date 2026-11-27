# 台灣勞動法規問答（tw-laborlaw-rag）

用日常用語問勞動法規，系統從條文中找出相關條文，再根據這些條文串流回答。**回答的每一句都標出條號**，下方列出引用的條文卡片，可以點開法務部原文與勞動部的說明頁。

- 收錄：《勞動基準法》、《勞工請假規則》、《最低工資法》的現行條文本文
- 不做：勞動部函釋、法院判決、法律意見

**線上網址：https://tw-labor-law-rag-s7fr.vercel.app**

完整規格與每一步的決定紀錄在 [PLAN.md](PLAN.md)。

## 架構

```mermaid
flowchart LR
  subgraph 離線同步 pnpm sync
    A[歐噴 API<br/>法規全文] --> B[切分<br/>一條一個 chunk] --> C[Gemini embedding<br/>1536 維] --> D[(Supabase<br/>Postgres + pgvector)]
  end
  subgraph 提問 POST /api/chat
    Q[問題] --> E{只有條號？}
    E -- 是 --> F[直接回條文<br/>不呼叫 LLM]
    E -- 否 --> G[條號精確比對 + 向量檢索] --> H{分數夠高？}
    H -- 否 --> I[回「依現有條文查不到」<br/>不呼叫 LLM]
    H -- 是 --> J[streamText<br/>Gemini 3.5 Flash-Lite] --> K[引用檢查<br/>lib/citations.ts] --> L[回答 + 引用卡片]
  end
  D -.RPC.-> G
```

| 部分     | 做法                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 資料     | [歐噴資料庫](https://data.openfun.tw/)的法務部法規資料；同步可重複執行，條文沒變就不重算 embedding                                         |
| 切分     | 一條一個 chunk，前面加「法規名稱 + 條號 + 章節」；勞基法第 2 條（用詞定義）依款切分，條號不變                                              |
| 檢索     | 問題提到的條號永遠排第一，其餘用 pgvector 餘弦相似度；檢索函式包成 Postgres RPC（`match_articles_vector`、`match_articles_keyword`）       |
| 回答     | Vercel AI SDK `streamText`；system prompt 要求只根據提供的條文、每句標條號，條文沒寫就說「依現有條文查不到」                               |
| 卡片     | 只由檢索結果產生，透過 AI SDK 的 data part 送到前端；勞動部說明連結只來自人工整理的 [data/official-links.json](data/official-links.json)   |
| 省 token | 只送檢索到的 5 條；只輸入條號、查不到、熱門問題都不呼叫 LLM；多輪對話只保留最近 3 輪；每次呼叫的 token 數寫進 server log（不記錄問題內容） |

技術棧：Next.js 16（App Router）、React 19、Tailwind CSS 4、Supabase Postgres + pgvector、Vercel AI SDK、Google Gemini、Vitest。

## 怎麼降低幻覺

RAG 讓模型「看著條文回答」，但不保證不出錯。這裡做的事：

1. **只給條文、要求標條號**：模型只拿到這一輪檢索到的條文，每一句都要標條號。
2. **程式檢查條號**：回答裡的條號會和這一輪的檢索結果比對（[lib/citations.ts](lib/citations.ts)），不在檢索結果裡的標示「無法驗證」，不做成可點的標籤、也不產生卡片。
3. **查不到就不問模型**：檢索分數全部過低時直接回「查不到」，不呼叫 LLM。
4. **卡片與連結不經過模型**：條文原文、法務部連結、勞動部連結都由程式產生。

還剩下的限制（詳見下方評測）：條號對但意思講錯，程式抓不到；範圍外但和勞動有關的問題（例如勞保、移工）擋不住，要靠模型拒答。

## 評測

評測直接呼叫檢索函式與 LLM，連真實資料庫，跟單元測試分開（`pnpm eval`）。結果存在 [eval/results/](eval/results/)。

### 出題依據

題目不是開發者自己判斷正確答案（[PLAN.md §6.2](PLAN.md)）：

- **勞動部常見問答**「勞動條件、就業平等」156 題：預期條號取自勞動部答案引用的條號，每題記錄來源網址。應答題 75 題另外各寫一個口語版；答案只引用其他法規的 45 題當作「刻意查不到」。
- **自擬題** 53 題：最早自己出的題目，保留比較。

### 檢索（2026-11-27，248 題）

| 題組                      | Recall@5 | Recall@8 | MRR   |
| ------------------------- | -------- | -------- | ----- |
| 勞動部原問法（75 題應答） | 81.1%    | 86.1%    | 0.790 |
| 勞動部口語版（75 題）     | 82.0%    | 88.5%    | 0.793 |
| 自擬（47 題應答）         | 98.9%    | 100%     | 0.957 |

- 自擬題幾乎滿分、沒有鑑別力，改用勞動部問答後才看得出差距。
- **混合檢索幫助有限**：加入 trigram 關鍵字檢索、RRF 合併後，MRR 只多約 0.01，所以線上沒有開 trigram。真正有效的是**勞基法第 2 條依款切分**：勞動部題目 Recall@5 從約 78% 升到 82%，有 8 題變好、沒有變差。
- 漏掉的多半是勞動部答案裡的「輔助引用」（定義條文、相關條文）。
- 刻意查不到的題目幾乎都還是會檢索到條文：範圍外但和勞動有關的問題，向量分數和應答題重疊，門檻擋不住。

### 回答（16 題，含 3 題刻意查不到）

| 模型                          | 引用正確率 | 拒答正確率 | 誤拒率 | 引用到預期條號 | 平均輸入 / 輸出 token |
| ----------------------------- | ---------- | ---------- | ------ | -------------- | --------------------- |
| Gemini 3.5 Flash-Lite（線上） | 90%        | 100%       | 0%     | 92%            | 1,117 / 70            |
| Gemini 3.8 Flash              | 97%        | 100%       | 0%     | 100%           | 1,117 / 141           |

- 「引用正確率」= 回答中的條號在這一輪檢索結果內的比例。沒通過的多半是模型轉述條文本文裡的內部引用（例如「依同法第三十二條」），不是憑空捏造。
- 3.8 Flash 較完整，但輸出約兩倍；線上先用 Flash-Lite，熱門問題中有一題改用 3.8 Flash 預先產生。
- 「內容正確性」（條號對但講錯）程式抓不到，目前靠人工抽查，紀錄在 [PLAN.md](PLAN.md) 第 3 步。

## 開發

需要 Node.js 22 以上與 pnpm（版本固定在 `package.json` 的 `packageManager`，可用 `corepack enable pnpm`）。

```bash
pnpm install
cp .env.example .env.local   # 填入下方的環境變數
pnpm dev                     # http://localhost:4000
```

| 環境變數                       | 用途                                                         |
| ------------------------------ | ------------------------------------------------------------ |
| `OPENFUN_TOKEN`                | 歐噴 API token（只有同步法規時需要）                         |
| `SUPABASE_URL`                 | Supabase 專案網址                                            |
| `SUPABASE_SECRET_KEY`          | Supabase secret key（`sb_secret_` 開頭），只在 server 端使用 |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Gemini API 金鑰                                              |

| 指令                                        | 說明                                                         |
| ------------------------------------------- | ------------------------------------------------------------ |
| `pnpm lint` / `typecheck` / `test`          | ESLint、型別檢查、Vitest 單元測試（不連資料庫）              |
| `pnpm format:check` / `lint:style`          | Prettier、Stylelint                                          |
| `pnpm sync` / `pnpm sync --dry-run`         | 同步法規到 Supabase（會寫資料庫、花 embedding 額度）／只比對 |
| `pnpm eval retrieval` / `pnpm eval answers` | 檢索評測（只算問題向量）／回答評測（呼叫 LLM）               |
| `pnpm eval:questions`                       | 從勞動部常見問答重新產生評測題目                             |
| `pnpm popular`                              | 預先產生熱門問題的回答（呼叫 LLM，產生後要人工審閱）         |

資料庫 schema 與 RPC 都在 [supabase/migrations/](supabase/migrations/)，用 Supabase CLI 套用（`pnpm exec supabase db push --remote`）。

## 資料來源與聲明

- 法規資料：[歐噴資料庫（data.openfun.tw）](https://data.openfun.tw/)／[法務部全國法規資料庫](https://law.moj.gov.tw/)
- 勞動部說明連結與評測題目：[勞動部常見問答](https://www.mol.gov.tw/1607/28690/2282/2284/)（只顯示連結，不把頁面內容送進 LLM）
- 本網站僅依法條本文，不含勞動部函釋，非法律意見。

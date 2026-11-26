-- 法規條文資料表：一條一個 chunk（PLAN.md §4.2）
-- 只給 server 端的 service_role 存取；anon / authenticated 沒有任何權限。

create extension if not exists vector with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create table public.law_articles (
  id              bigint generated always as identity primary key,
  law_name        text not null,                 -- LawName，例如「勞動基準法」
  law_code        text not null,                 -- LawID（法務部 pcode），例如 'N0030001'
  article_no      text not null,                 -- '42'、'10-1'
  article_order   integer not null,              -- 在原文中的順序，排序用
  chapter         text,                          -- 章（與節）名稱；沒有分章的法規為 null
  content         text not null,                 -- 條文本文，項之間用換行分隔
  search_text     text not null,                 -- 法規名 + 條號 + 章節 + 本文
  content_hash    text not null,                 -- search_text 的雜湊值，判斷要不要重算 embedding
  source_url      text not null,                 -- 法務部單條原文連結
  law_modified_at date,                          -- LawModifiedDate（整部法規的最後異動日期）
  embedding       extensions.vector(1536),       -- Gemini embedding，輸出維度 1536
  embedding_model text,                          -- 產生 embedding 的模型；換模型時據此重算
  updated_at      timestamptz not null default now(),
  constraint law_articles_law_code_article_no_key unique (law_code, article_no)
);

comment on table public.law_articles is '勞動法規條文，一條一列，由 scripts/sync-laws.ts 同步';

-- 向量檢索（餘弦相似度）
create index law_articles_embedding_idx on public.law_articles using hnsw (embedding extensions.vector_cosine_ops);

-- 中文關鍵字檢索（trigram）
create index law_articles_search_text_trgm_idx on public.law_articles using gin (search_text extensions.gin_trgm_ops);

-- 權限：開啟 RLS 且不建立任何 policy，anon / authenticated 讀不到任何資料；
-- service_role 會繞過 RLS，但仍需要明確授權（專案已關閉新資料表的自動授權）。
alter table public.law_articles enable row level security;

revoke all on table public.law_articles from anon, authenticated;
grant select, insert, update, delete on table public.law_articles to service_role;

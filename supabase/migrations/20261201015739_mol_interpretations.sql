-- 勞動部函釋（PLAN.md §8 第 10 步）：勞動法令查詢系統的行政函釋，一筆一列。
-- 只收勞基法、施行細則、勞工請假規則、最低工資法的相關函釋，排除已廢止的（字號標「廢」）。
-- 只給 server 端的 service_role 存取；anon / authenticated 沒有任何權限。

create table public.mol_interpretations (
  id              text primary key,              -- 發文日期 + 文號，例如 '2026-01-09:1140149454'
  doc_no          text not null,                 -- 發文字號，例如「勞動條 2字第 1140149454 號函」
  issuer          text not null,                 -- 發文單位，例如「勞動部」「行政院勞工委員會」
  issued_on       date,                          -- 發文日期
  subject         text not null,                 -- 要旨
  body            text not null,                 -- 主旨、說明（不含正本、副本）
  related_keys    text[] not null default '{}',  -- 相關法條中收錄的條文，例如 {'勞動基準法:24'}
  search_text     text not null,                 -- 相關法條 + 要旨 + 說明開頭，embedding 的輸入
  content_hash    text not null,                 -- search_text 的雜湊值，判斷要不要重算 embedding
  source_url      text not null,                 -- 勞動法令查詢系統的固定連結
  embedding       extensions.vector(1536),       -- Gemini embedding，輸出維度 1536（與條文相同）
  embedding_model text,                          -- 產生 embedding 的模型；換模型時據此重算
  updated_at      timestamptz not null default now(),
  constraint mol_interpretations_source_url_check check (source_url like 'https://laws.mol.gov.tw/%')
);

comment on table public.mol_interpretations is '勞動部函釋（勞動法令查詢系統，政府資料開放授權條款第 1 版），由 scripts/sync-mol-interp.ts 同步';

create index mol_interpretations_embedding_idx on public.mol_interpretations using hnsw (embedding extensions.vector_cosine_ops);
create index mol_interpretations_related_keys_idx on public.mol_interpretations using gin (related_keys);

alter table public.mol_interpretations enable row level security;

revoke all on table public.mol_interpretations from anon, authenticated;
grant select, insert, update, delete on table public.mol_interpretations to service_role;

-- 向量檢索（餘弦相似度），與 match_articles_vector 用同一個問題向量
create or replace function public.match_interps_vector(
  query_embedding extensions.vector(1536),
  match_count     integer default 3
)
returns table (
  id           text,
  doc_no       text,
  issuer       text,
  issued_on    date,
  subject      text,
  body         text,
  related_keys text[],
  source_url   text,
  similarity   double precision
)
language sql
stable
security invoker
set search_path = ''
as $$
  select i.id, i.doc_no, i.issuer, i.issued_on, i.subject, i.body, i.related_keys, i.source_url,
         1 - (i.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.mol_interpretations as i
  where i.embedding is not null
  order by i.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(match_count, 1), 20);
$$;

-- 檢索到的條文帶出函釋：只看相關法條包含其中任一條的函釋，依和問題的相似度排序。
-- 先用 GIN 索引篩出候選（materialized，避免 HNSW 先取近鄰再篩選造成筆數不足），再精確計算距離。
create or replace function public.match_interps_for_articles(
  query_embedding extensions.vector(1536),
  article_keys    text[],
  match_count     integer default 3
)
returns table (
  id           text,
  doc_no       text,
  issuer       text,
  issued_on    date,
  subject      text,
  body         text,
  related_keys text[],
  source_url   text,
  similarity   double precision
)
language sql
stable
security invoker
set search_path = ''
as $$
  with candidates as materialized (
    select * from public.mol_interpretations as i
    where i.embedding is not null and i.related_keys operator(pg_catalog.&&) article_keys
  )
  select c.id, c.doc_no, c.issuer, c.issued_on, c.subject, c.body, c.related_keys, c.source_url,
         1 - (c.embedding operator(extensions.<=>) query_embedding) as similarity
  from candidates as c
  order by c.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(match_count, 1), 20);
$$;

revoke all on function public.match_interps_vector(extensions.vector, integer) from public, anon, authenticated;
grant execute on function public.match_interps_vector(extensions.vector, integer) to service_role;
revoke all on function public.match_interps_for_articles(extensions.vector, text[], integer) from public, anon, authenticated;
grant execute on function public.match_interps_for_articles(extensions.vector, text[], integer) to service_role;

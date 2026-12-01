-- 勞動部常見問答（PLAN.md §8 第 9 步）：條文以外的第二種資料來源，一題一列。
-- 只放「放進資料庫」那一份（lib/mol-faq.ts 的 isHeldOut 為 false），held-out 的問答只當評測題目。
-- 只給 server 端的 service_role 存取；anon / authenticated 沒有任何權限。

create table public.mol_faqs (
  id              text primary key,              -- 勞動部問答編號，例如 '7270'
  category        text not null,                 -- 大分類，例如「勞動條件、就業平等」
  subcategory     text,                          -- 次分類，例如「工時(休息、休假、請假)」
  question        text not null,                 -- 問題（標題）
  answer          text not null,                 -- 答案全文
  search_text     text not null,                 -- 分類 + 問題 + 答案（截斷），embedding 的輸入
  content_hash    text not null,                 -- search_text 的雜湊值，判斷要不要重算 embedding
  source_url      text not null,                 -- 勞動部原頁面，必須是 https://www.mol.gov.tw/ 開頭
  mol_updated_at  date,                          -- 頁面上的更新日期
  embedding       extensions.vector(1536),       -- Gemini embedding，輸出維度 1536（與條文相同）
  embedding_model text,                          -- 產生 embedding 的模型；換模型時據此重算
  updated_at      timestamptz not null default now(),
  constraint mol_faqs_source_url_check check (source_url like 'https://www.mol.gov.tw/%')
);

comment on table public.mol_faqs is '勞動部常見問答（政府資料開放授權條款第 1 版），由 scripts/sync-mol-faq.ts 同步';

-- 目前約 160 列，全表掃描就很快；先建 HNSW 索引，資料變多時不用再改
create index mol_faqs_embedding_idx on public.mol_faqs using hnsw (embedding extensions.vector_cosine_ops);

alter table public.mol_faqs enable row level security;

revoke all on table public.mol_faqs from anon, authenticated;
grant select, insert, update, delete on table public.mol_faqs to service_role;

-- 向量檢索（餘弦相似度），與 match_articles_vector 用同一個問題向量
create or replace function public.match_faqs_vector(
  query_embedding extensions.vector(1536),
  match_count     integer default 3
)
returns table (
  id             text,
  subcategory    text,
  question       text,
  answer         text,
  source_url     text,
  mol_updated_at date,
  similarity     double precision
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    f.id,
    f.subcategory,
    f.question,
    f.answer,
    f.source_url,
    f.mol_updated_at,
    1 - (f.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.mol_faqs as f
  where f.embedding is not null
  order by f.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(match_count, 1), 20);
$$;

revoke all on function public.match_faqs_vector(extensions.vector, integer) from public, anon, authenticated;
grant execute on function public.match_faqs_vector(extensions.vector, integer) to service_role;

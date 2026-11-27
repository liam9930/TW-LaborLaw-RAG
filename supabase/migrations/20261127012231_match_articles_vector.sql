-- 向量檢索：依餘弦相似度回傳最接近的條文（PLAN.md §5.2 第 3 路）
-- 由 Route Handler 透過 Supabase RPC 呼叫；只開放給 service_role。

create function public.match_articles_vector(
  query_embedding extensions.vector(1536),
  match_count     integer default 8
)
returns table (
  law_name    text,
  law_code    text,
  article_no  text,
  chapter     text,
  content     text,
  source_url  text,
  similarity  double precision
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    a.law_name,
    a.law_code,
    a.article_no,
    a.chapter,
    a.content,
    a.source_url,
    1 - (a.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.law_articles as a
  where a.embedding is not null
  order by a.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(match_count, 1), 50);
$$;

comment on function public.match_articles_vector is '向量檢索：回傳與 query_embedding 餘弦相似度最高的條文，similarity = 1 - 餘弦距離';

-- 函式預設會授權給 PUBLIC，要明確收回
revoke all on function public.match_articles_vector(extensions.vector, integer) from public, anon, authenticated;
grant execute on function public.match_articles_vector(extensions.vector, integer) to service_role;

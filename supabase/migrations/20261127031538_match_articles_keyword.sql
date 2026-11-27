-- 關鍵字檢索：pg_trgm word_similarity（PLAN.md §5.2 第 2 路）
-- Postgres 的 to_tsvector 不會斷中文詞；pg_trgm 以連續三個字元比對，中文也適用。
-- word_similarity(問題, 條文) 看條文中最接近問題的一段，條文長短不影響分數。
-- 由 Route Handler 透過 Supabase RPC 呼叫；只開放給 service_role。

create function public.match_articles_keyword(
  query_text  text,
  match_count integer default 8
)
returns table (
  law_name    text,
  law_code    text,
  article_no  text,
  chapter     text,
  content     text,
  source_url  text,
  score       double precision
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
    extensions.word_similarity(query_text, a.search_text)::double precision as score
  from public.law_articles as a
  where extensions.word_similarity(query_text, a.search_text) > 0
  order by score desc, a.law_code, a.article_order
  limit least(greatest(match_count, 1), 50);
$$;

comment on function public.match_articles_keyword is '關鍵字檢索：回傳 word_similarity(query_text, search_text) 最高的條文，score 介於 0 到 1';

-- 函式預設會授權給 PUBLIC，要明確收回
revoke all on function public.match_articles_keyword(text, integer) from public, anon, authenticated;
grant execute on function public.match_articles_keyword(text, integer) to service_role;

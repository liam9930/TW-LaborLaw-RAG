-- 依款切分（PLAN.md §5.1）：少數條文（例如勞基法第 2 條用詞定義）一款一個 chunk。
-- part_no = 0 表示整條一個 chunk；依款切分時為款次（從 1 開始）。
-- 依款切分的每一列 content 都存整條本文（引用卡片與 prompt 用整條），search_text / embedding 只有前言與這一款。

alter table public.law_articles add column part_no integer not null default 0;

comment on column public.law_articles.part_no is '0：整條一個 chunk；依款切分時為款次（從 1 開始）';

alter table public.law_articles drop constraint law_articles_law_code_article_no_key;
alter table public.law_articles add constraint law_articles_law_code_article_no_part_no_key unique (law_code, article_no, part_no);

-- 同一條的多個款可能同時命中，檢索結果每條只留分數最高的一款。
-- distinct on 需要先算完全部列的距離，用不到 HNSW 索引；目前只有一百多列，全表掃描很快，條文變多時再評估。

create or replace function public.match_articles_vector(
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
  select best.law_name, best.law_code, best.article_no, best.chapter, best.content, best.source_url, best.similarity
  from (
    select distinct on (a.law_code, a.article_no)
      a.law_name,
      a.law_code,
      a.article_no,
      a.chapter,
      a.content,
      a.source_url,
      1 - (a.embedding operator(extensions.<=>) query_embedding) as similarity
    from public.law_articles as a
    where a.embedding is not null
    order by a.law_code, a.article_no, a.embedding operator(extensions.<=>) query_embedding
  ) as best
  order by best.similarity desc
  limit least(greatest(match_count, 1), 50);
$$;

create or replace function public.match_articles_keyword(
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
  select best.law_name, best.law_code, best.article_no, best.chapter, best.content, best.source_url, best.score
  from (
    select distinct on (a.law_code, a.article_no)
      a.law_name,
      a.law_code,
      a.article_no,
      a.chapter,
      a.content,
      a.source_url,
      a.article_order,
      extensions.word_similarity(query_text, a.search_text)::double precision as score
    from public.law_articles as a
    where extensions.word_similarity(query_text, a.search_text) > 0
    order by a.law_code, a.article_no, extensions.word_similarity(query_text, a.search_text) desc
  ) as best
  order by best.score desc, best.law_code, best.article_order
  limit least(greatest(match_count, 1), 50);
$$;

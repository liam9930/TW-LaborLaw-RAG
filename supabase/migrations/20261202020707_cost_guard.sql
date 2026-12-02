-- 成本保護（PLAN.md §5.4）：依 IP 限流、全站每日 LLM 次數上限、回答快取。
-- 只給 server 端的 service_role 存取；anon / authenticated 沒有任何權限。

-- 用量事件：一列一次請求或一次 LLM 呼叫。IP 只存 HMAC 雜湊（lib/cost-guard.ts 的 hashIp），不存原始 IP 與問題內容。
create table public.usage_events (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind       text not null check (kind in ('chat', 'screenshot', 'llm')),  -- chat / screenshot：依 IP 限流的請求；llm：實際呼叫 LLM
  ip_hash    text                                                         -- llm 列不記 IP
);

comment on table public.usage_events is '限流與每日 LLM 上限的計數，只保留約 3 天';

create index usage_events_kind_ip_created_idx on public.usage_events (kind, ip_hash, created_at);
create index usage_events_created_idx on public.usage_events (created_at);

alter table public.usage_events enable row level security;

revoke all on table public.usage_events from anon, authenticated;
grant select, insert, delete on table public.usage_events to service_role;

-- 依 IP 限流：沒超過就記一筆並回 'ok'；超過回 'minute' 或 'day'（超過的請求不記）。
create function public.check_rate_limit(
  p_ip_hash    text,
  p_kind       text,
  p_per_minute integer,
  p_per_day    integer
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_minute integer;
  v_day    integer;
begin
  -- 同一個 IP 同時送多個請求時依序計數
  perform pg_advisory_xact_lock(hashtext('rate:' || p_kind || ':' || p_ip_hash));

  select
    count(*) filter (where e.created_at > now() - interval '1 minute'),
    count(*)
  into v_minute, v_day
  from public.usage_events as e
  where e.kind = p_kind and e.ip_hash = p_ip_hash and e.created_at > now() - interval '1 day';

  if v_minute >= p_per_minute then
    return 'minute';
  end if;
  if v_day >= p_per_day then
    return 'day';
  end if;

  insert into public.usage_events (kind, ip_hash) values (p_kind, p_ip_hash);

  -- 順手清掉 3 天前的紀錄（大約每 50 次清一次）
  if random() < 0.02 then
    delete from public.usage_events where created_at < now() - interval '3 days';
  end if;
  return 'ok';
end;
$$;

-- 全站每日 LLM 上限（臺灣時間 0 點重設）：還有額度就記一筆並回 true，用完回 false。
create function public.reserve_llm_call(p_per_day integer)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_day_start timestamptz := date_trunc('day', now() at time zone 'Asia/Taipei') at time zone 'Asia/Taipei';
  v_used      integer;
begin
  perform pg_advisory_xact_lock(hashtext('llm-budget'));

  select count(*) into v_used
  from public.usage_events as e
  where e.kind = 'llm' and e.created_at >= v_day_start;

  if v_used >= p_per_day then
    return false;
  end if;

  insert into public.usage_events (kind) values ('llm');
  return true;
end;
$$;

revoke all on function public.check_rate_limit(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, text, integer, integer) to service_role;
revoke all on function public.reserve_llm_call(integer) from public, anon, authenticated;
grant execute on function public.reserve_llm_call(integer) to service_role;

-- 回答快取：對話第一題、短問題的 LLM 回答。不存問題原文，只存問題向量。
-- sources_key 是「模型 + system prompt + 這一輪送進 prompt 的條文／問答／函釋（含內容）」的雜湊（lib/cost-guard.ts 的 answerCacheKey）：
-- 只有檢索結果完全相同才會命中，所以引用的條號與問答、函釋代號一定對得上；修法、改 prompt 或換模型後舊快取自然不再命中。
create table public.answer_cache (
  id          bigint generated always as identity primary key,
  sources_key text not null,
  embedding   extensions.vector(1536) not null,  -- 問題向量（與檢索用的是同一個）
  answer      text not null,
  model       text not null,
  created_at  timestamptz not null default now(),
  hit_count   integer not null default 0,
  last_hit_at timestamptz
);

comment on table public.answer_cache is '回答快取：檢索結果相同且問題向量夠接近時直接用舊回答，不呼叫 LLM';

-- 先用 sources_key 篩，同一組來源的列很少，不需要向量索引
create index answer_cache_sources_key_idx on public.answer_cache (sources_key);

alter table public.answer_cache enable row level security;

revoke all on table public.answer_cache from anon, authenticated;
grant select, insert, update, delete on table public.answer_cache to service_role;

-- 找快取：同一組來源裡最接近的一題，相似度達門檻才回傳，並記錄命中次數。
create function public.use_answer_cache(
  query_embedding extensions.vector(1536),
  p_sources_key   text,
  p_min_similarity double precision
)
returns table (
  answer     text,
  similarity double precision
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id         bigint;
  v_answer     text;
  v_similarity double precision;
begin
  select c.id, c.answer, 1 - (c.embedding operator(extensions.<=>) query_embedding)
  into v_id, v_answer, v_similarity
  from public.answer_cache as c
  where c.sources_key = p_sources_key
  order by c.embedding operator(extensions.<=>) query_embedding
  limit 1;

  if v_id is null or v_similarity < p_min_similarity then
    return;
  end if;

  update public.answer_cache set hit_count = hit_count + 1, last_hit_at = now() where id = v_id;
  answer := v_answer;
  similarity := v_similarity;
  return next;
end;
$$;

revoke all on function public.use_answer_cache(extensions.vector, text, double precision) from public, anon, authenticated;
grant execute on function public.use_answer_cache(extensions.vector, text, double precision) to service_role;

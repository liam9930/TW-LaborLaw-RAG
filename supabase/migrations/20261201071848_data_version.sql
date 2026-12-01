-- 資料版本：記錄每次正式同步的時間，並提供各法規的最後修正日期，顯示在說明頁與頁尾。
-- 只給 server 端的 service_role 存取。

-- 同步紀錄：每次正式同步成功（含核對）後寫一筆；--dry-run 不寫。
create table public.sync_runs (
  id          bigint generated always as identity primary key,
  source      text not null check (source in ('laws')),  -- 資料來源；之後問答、函釋要記錄時再擴充
  finished_at timestamptz not null default now(),        -- 同步完成（核對通過）的時間
  embedded    integer not null,                          -- 重算 embedding 的條數
  updated     integer not null,                          -- 只更新欄位的條數
  unchanged   integer not null,                          -- 沒變的條數
  deleted     integer not null                           -- 刪除的條數
);

comment on table public.sync_runs is '資料同步紀錄，由 scripts/sync-laws.ts 在正式同步成功後寫入';

create index sync_runs_source_finished_at_idx on public.sync_runs (source, finished_at desc);

alter table public.sync_runs enable row level security;

revoke all on table public.sync_runs from anon, authenticated;
grant select, insert on table public.sync_runs to service_role;

-- 各法規的最後修正日期（LawModifiedDate）與條文數，說明頁的「資料版本」用。
create function public.law_versions()
returns table (
  law_code        text,
  law_name        text,
  law_modified_at date,
  article_count   integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    a.law_code,
    max(a.law_name) as law_name,
    max(a.law_modified_at) as law_modified_at,
    count(distinct a.article_no)::integer as article_count
  from public.law_articles as a
  group by a.law_code;
$$;

comment on function public.law_versions is '各法規的最後修正日期與條文數（依款切分的條文只算一條）';

-- 函式預設會授權給 PUBLIC，要明確收回
revoke all on function public.law_versions() from public, anon, authenticated;
grant execute on function public.law_versions() to service_role;

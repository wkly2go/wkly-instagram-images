-- 네이버 검색어 트렌드 판정 기록 (원자료 ratio는 저장하지 않고 요약 판정만 저장)
create table if not exists public.trend_checks (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  topic text not null,
  keywords text[] not null,
  window_start date,
  window_end date,
  weeks_total int,
  weeks_active int,
  peak_share numeric,
  recent_vs_early numeric,
  verdict text not null,
  note text
);
comment on table public.trend_checks is '네이버 검색어 트렌드 누적 여부 판정 기록. 요약 값만 저장(원자료 저장 안 함). 대표 승인 2026-11-08.';
comment on column public.trend_checks.verdict is 'accumulated | spike | low | error';
alter table public.trend_checks enable row level security;
revoke all on public.trend_checks from anon, authenticated;

-- Edge Function 호출 확인용 토큰 (값은 DB 안에서만 생성·사용, 외부 노출 없음)
create table if not exists public.trend_proxy_auth (
  token text not null
);
alter table public.trend_proxy_auth enable row level security;
revoke all on public.trend_proxy_auth from anon, authenticated;
insert into public.trend_proxy_auth (token)
select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
where not exists (select 1 from public.trend_proxy_auth);

-- 호출용 함수: 예약 작업이 SQL로 호출하면 Edge Function이 판정 후 trend_checks에 한 줄을 남긴다
create or replace function public.trend_check(p_topic text, p_keywords text[], p_weeks int default 12)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  t text;
  rid bigint;
begin
  select token into t from public.trend_proxy_auth limit 1;
  select net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/naver-trend-check',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-wkly-token', t),
    body := jsonb_build_object('topic', p_topic, 'keywords', to_jsonb(p_keywords), 'weeks', p_weeks)
  ) into rid;
  return rid;
end;
$$;
revoke all on function public.trend_check(text, text[], int) from public, anon, authenticated;;


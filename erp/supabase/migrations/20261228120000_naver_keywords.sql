-- 네이버 검색어 살피기와 조정의 부르는 길과 기록 (2026-12-28 · 함수 naver-keywords)
create table if not exists private.naver_keyword_runs (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  request jsonb not null,
  result jsonb not null
);
alter table private.naver_keyword_runs enable row level security;
revoke all on private.naver_keyword_runs from public, anon, authenticated;

create or replace function public.naver_keyword_run_put(p_request jsonb, p_result jsonb) returns void
language sql security definer set search_path to '' as $$
  insert into private.naver_keyword_runs (request, result) values (p_request, p_result)
$$;
revoke all on function public.naver_keyword_run_put(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.naver_keyword_run_put(jsonb, jsonb) to service_role;

create or replace function private.naver_keywords_call(p_body jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare v_key text;
begin
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return; end if;
  perform net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/naver-keywords',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := p_body, timeout_milliseconds := 120000);
end $$;
revoke all on function private.naver_keywords_call(jsonb) from public, anon, authenticated;

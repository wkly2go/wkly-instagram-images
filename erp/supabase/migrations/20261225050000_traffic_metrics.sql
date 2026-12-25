-- 매일 성과 자료 (2026-12-25 대표 '왜빼? 다 포함해 · 모든 포탈에 유입량을 포함한 분석데이타를 일일보고해')
--  홈페이지 방문 · 포털별 유입 · 검색 성적(구글 · 빙) · 게시물 광고 · 유튜브 상세를 서버 함수 traffic-sync 가 매일 09:25 에 읽어 하루 단위로 쌓는다
--  한 줄 = day · source · dim · name. 못 받은 값은 줄이 없다(0 으로 적지 않음)
create table if not exists public.traffic_metrics (
  day date not null,
  source text not null check (source in ('home', 'ga4', 'gsc', 'bing', 'meta_ad', 'youtube')),
  dim text not null check (char_length(dim) between 1 and 20),
  name text not null check (char_length(name) <= 300),
  metrics jsonb not null check (jsonb_typeof(metrics) = 'object'),
  measured_at timestamptz not null default now(),
  primary key (day, source, dim, name)
);
alter table public.traffic_metrics enable row level security;
drop policy if exists traffic_metrics_read on public.traffic_metrics;
create policy traffic_metrics_read on public.traffic_metrics for select to authenticated using ((select public.is_active_member()));
revoke all on public.traffic_metrics from anon, authenticated;
grant select on public.traffic_metrics to authenticated;
grant select, insert, update on public.traffic_metrics to service_role;

-- 이 함수가 쓰는 열쇠만
create or replace function public.traffic_secret_get(p_name text)
returns text language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = p_name
    and p_name in ('GOOGLE_CLIENT_SECRET', 'GOOGLE_ANALYTICS_REFRESH_TOKEN', 'YOUTUBE_REFRESH_TOKEN', 'BING_WEBMASTER_KEY', 'META_ADS_TOKEN', 'HOME_TRAFFIC_KEY', 'GDRIVE_SYNC_KEY') limit 1
$$;
create or replace function private.traffic_secret_put(p_name text, p_value text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if length(coalesce(p_value, '')) not between 20 and 1000 then raise exception '열쇠 형식을 확인해 주세요.' using errcode = '22023'; end if;
  select id into v_id from vault.secrets where name = p_name;
  if v_id is null then perform vault.create_secret(p_value, p_name, p_note); else perform vault.update_secret(v_id, p_value); end if;
end $$;
create or replace function public.traffic_google_token_set(p_value text)
returns void language sql security definer set search_path = '' as $$ select private.traffic_secret_put('GOOGLE_ANALYTICS_REFRESH_TOKEN', p_value, '구글 애널리틱스 · 서치 콘솔 읽기 (traffic-sync 함수)') $$;
-- 빙 열쇠는 관리자가 화면에서 직접 넣는다
create or replace function public.bing_key_set(p_value text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce((select public.is_admin()), false) then raise exception '관리자만 등록할 수 있습니다.' using errcode = '42501'; end if;
  perform private.traffic_secret_put('BING_WEBMASTER_KEY', btrim(p_value), '빙 웹마스터 도구 읽기 (traffic-sync 함수)');
end $$;
-- 화면: 연결됐는지와 마지막 결과만
create or replace function public.traffic_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when (select public.is_active_member()) then jsonb_build_object(
    'google', exists (select 1 from vault.secrets where name = 'GOOGLE_ANALYTICS_REFRESH_TOKEN'),
    'bing', exists (select 1 from vault.secrets where name = 'BING_WEBMASTER_KEY'),
    'info', (select value from public.app_settings where key = 'traffic_sync_info')) end
$$;

create or replace function private.traffic_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/traffic-sync',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := '{"action":"tick"}'::jsonb, timeout_milliseconds := 120000);
end $$;
-- 빙 열쇠를 넣은 관리자가 바로 결과를 보게
create or replace function public.traffic_refresh()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce((select public.is_admin()), false) then raise exception '관리자만 할 수 있습니다.' using errcode = '42501'; end if;
  perform private.traffic_tick();
end $$;

revoke all on function public.traffic_secret_get(text), public.traffic_google_token_set(text), public.bing_key_set(text), public.traffic_status(), public.traffic_refresh() from public, anon, authenticated;
revoke all on function private.traffic_secret_put(text, text, text), private.traffic_tick() from public, anon, authenticated, service_role;
grant execute on function public.traffic_secret_get(text), public.traffic_google_token_set(text) to service_role;
grant execute on function public.bing_key_set(text), public.traffic_status(), public.traffic_refresh() to authenticated;

-- 홈페이지 DB(qtfxdqvrqtwuswjriosj)의 wkly_traffic_day 를 부를 때 쓰는 공개 열쇠. 합계는 금고 HOME_TRAFFIC_KEY 의 지문이 맞아야만 나온다
insert into public.app_settings (key, value) values ('homepage_publishable_key', to_jsonb('sb_publishable_AVtR2uNApdIaEu80dJyezA_AaUP-qYO'::text)) on conflict (key) do update set value = excluded.value;
-- 매일 09:25 (한국 시간) — 09:46 에 시작하는 매일 보고가 읽는다
select cron.schedule('traffic_sync', '25 0 * * *', 'select private.traffic_tick()');
notify pgrst, 'reload schema';

-- 실제 계정으로 사람이 해 볼 것
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('traffic-connect', '마케팅', 'PC', '관리자', '구글과 빙 검색 통계가 이어지는지',
   E'콘텐츠 제작실 › 제작 › 촬영 영상 편집의 ''채널 연결''을 엽니다.\n''구글 통계 연결''을 누르고 회사 구글 계정으로 모두 허용합니다.\n''켜는 화면 열기''가 보이면 열어서 켠 뒤 ''다시 확인''을 누릅니다.\n빙 열쇠를 붙여 넣고 ''등록''을 누릅니다.',
   '두 줄 모두 ''매일 아침 자동으로 받습니다.''라고 보입니다.', '/review', '2026-12-25', 1279)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

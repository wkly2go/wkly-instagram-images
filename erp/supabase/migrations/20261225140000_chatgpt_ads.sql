-- ChatGPT 광고 성과를 매일 받기 (2026-12-25 대표 'ChatGPT 광고도 인트라넷에 연결해')
--  읽기 전용 열쇠를 관리자가 외부 연결 화면에서 넣으면 traffic-sync 가 매일 09:25 에 캠페인별 노출 · 클릭 · 비용을 ad_daily 에 쌓는다
--  광고를 켜거나 고치는 요청은 없다. 기존 자료는 바꾸지 않음
alter table public.ad_daily drop constraint if exists ad_daily_platform_check;
alter table public.ad_daily add constraint ad_daily_platform_check check (platform in ('Google', 'Meta', 'Naver', 'ChatGPT', '기타'));

create or replace function public.traffic_secret_get(p_name text)
returns text language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = p_name
    and p_name in ('GOOGLE_CLIENT_SECRET', 'GOOGLE_ANALYTICS_REFRESH_TOKEN', 'YOUTUBE_REFRESH_TOKEN', 'BING_WEBMASTER_KEY', 'META_ADS_TOKEN', 'CHATGPT_ADS_KEY', 'HOME_TRAFFIC_KEY', 'GDRIVE_SYNC_KEY') limit 1
$$;
create or replace function public.chatgpt_ads_key_set(p_value text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce((select public.is_admin()), false) then raise exception '관리자만 등록할 수 있습니다.' using errcode = '42501'; end if;
  perform private.traffic_secret_put('CHATGPT_ADS_KEY', btrim(p_value), 'ChatGPT 광고 성과 읽기 (traffic-sync 함수)');
end $$;
create or replace function public.traffic_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when (select public.is_active_member()) then jsonb_build_object(
    'google', exists (select 1 from vault.secrets where name = 'GOOGLE_ANALYTICS_REFRESH_TOKEN'),
    'bing', exists (select 1 from vault.secrets where name = 'BING_WEBMASTER_KEY'),
    'chatgpt', exists (select 1 from vault.secrets where name = 'CHATGPT_ADS_KEY'),
    'info', (select value from public.app_settings where key = 'traffic_sync_info')) end
$$;
revoke all on function public.chatgpt_ads_key_set(text) from public, anon, authenticated;
grant execute on function public.chatgpt_ads_key_set(text) to authenticated;
notify pgrst, 'reload schema';

-- 실제 계정으로 사람이 해 볼 것
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('chatgpt-ads-connect', '마케팅', 'PC', '관리자', 'ChatGPT 광고 성과가 이어지는지',
   E'외부 연결에서 ChatGPT 광고의 ''연결''을 누르고 ''열쇠 화면 열기''를 엽니다.\n맨 아래 ''API 키''에서 ''새 키 만들기''를 누르고, 읽기 전용을 고를 수 있으면 고른 뒤 열쇠를 복사합니다.\n외부 연결로 돌아와 ''붙여 넣고 연결''을 누릅니다.',
   'ChatGPT 광고 줄이 ''연결됨''으로 바뀌고 빨간 글이 없습니다.', '/connect', '2026-12-25', 1283)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

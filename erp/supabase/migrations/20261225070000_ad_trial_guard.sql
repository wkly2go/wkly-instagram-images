-- 승인된 광고 집행안의 총액 · 하루 한도를 한 시간마다 지킴 (2026-12-25 대표 '한달 광고비 200만원으로 완전 자동화로 광고를 집행해봐')
--  집행안(ad_plans · private.ad_plan_live)이 없으면 아무것도 하지 않는다. 규칙은 서버 함수 ad-autopilot/trial.ts 하나.
create table if not exists public.ad_trial_state (
  id smallint primary key default 1 check (id = 1),
  plan_id uuid,
  running boolean not null default false,
  started_at timestamptz,
  -- 끝날 때 구글까지 멈췄는지 (스크립트가 알려 줌)
  google_done boolean not null default true,
  -- ChatGPT 에 실제로 맡긴 돈 (비용을 받을 수 없어 전부 쓴 것으로 셈 · 비어 있으면 집행안의 금액)
  chatgpt integer check (chatgpt >= 0),
  seen jsonb not null default '{}'::jsonb check (jsonb_typeof(seen) = 'object'),
  verdict jsonb,
  checked_at timestamptz
);
insert into public.ad_trial_state (id) values (1) on conflict do nothing;
-- 한도 때문에 서버가 멈춘 캠페인 (사람이 멈춘 것은 여기에 없어 다시 켜지지 않음)
create table if not exists public.ad_trial_paused (
  platform text not null check (platform in ('meta', 'naver', 'google')),
  campaign_id text not null,
  reason text not null check (reason in ('하루', '누락')),
  day date not null default (now() at time zone 'Asia/Seoul')::date,
  primary key (platform, campaign_id)
);
alter table public.ad_trial_state enable row level security;
alter table public.ad_trial_paused enable row level security;
create policy ad_trial_state_admin on public.ad_trial_state for select to authenticated using ((select public.is_admin()));
create policy ad_trial_paused_admin on public.ad_trial_paused for select to authenticated using ((select public.is_admin()));
revoke all on public.ad_trial_state, public.ad_trial_paused from anon, authenticated;
grant select on public.ad_trial_state, public.ad_trial_paused to authenticated;
grant select, insert, update, delete on public.ad_trial_state, public.ad_trial_paused to service_role;

alter table public.ad_autopilot_actions drop constraint if exists ad_autopilot_actions_platform_check;
alter table public.ad_autopilot_actions add constraint ad_autopilot_actions_platform_check check (platform in ('meta', 'naver', 'google'));

-- 지금 유효한 집행안. 집행안 기능이 아직 없으면 null
create or replace function public.ad_trial_plan()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if to_regprocedure('private.ad_plan_live()') is null then return null; end if;
  execute 'select jsonb_build_object(''id'', p.id, ''total'', p.total, ''start_on'', p.start_on, ''end_on'', p.end_on, ''media'', p.media) from private.ad_plan_live() p limit 1' into v;
  return v;
end $$;

-- 구글 애즈 스크립트가 쓰는 열쇠: 관리자가 화면에서 스크립트를 복사할 때마다 새로 만들고 앞 열쇠는 못 쓰게 됨
create or replace function public.ad_google_key_new()
returns text language plpgsql volatile security definer set search_path = '' as $$
declare v_id uuid; v_key text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not coalesce((select public.is_admin()), false) then raise exception '관리자만 만들 수 있습니다.' using errcode = '42501'; end if;
  select id into v_id from vault.secrets where name = 'AD_GOOGLE_SCRIPT_KEY';
  if v_id is null then perform vault.create_secret(v_key, 'AD_GOOGLE_SCRIPT_KEY', '구글 애즈 스크립트가 비용을 보낼 때 쓰는 열쇠 (ad-autopilot)'); else perform vault.update_secret(v_id, v_key); end if;
  return v_key;
end $$;
create or replace function public.ad_google_key_get()
returns text language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'AD_GOOGLE_SCRIPT_KEY' limit 1
$$;
revoke all on function public.ad_trial_plan(), public.ad_google_key_new(), public.ad_google_key_get() from public, anon, authenticated;
grant execute on function public.ad_trial_plan(), public.ad_google_key_get() to service_role;
grant execute on function public.ad_google_key_new() to authenticated;

-- 한 시간마다: 집행안이 살아 있거나, 방금 끝나 멈출 것이 남았을 때만 부름
create or replace function private.ad_trial_tick()
returns void language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  if public.ad_trial_plan() is null and not exists (select 1 from public.ad_trial_state where running) then return; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return; end if;
  perform net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/ad-autopilot',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := '{"action":"guard"}'::jsonb,
    timeout_milliseconds := 120000
  );
end $$;
-- 아침 판단: 자동 운영을 꺼 두었어도 승인된 집행안이 있는 동안은 돈다
create or replace function private.ad_autopilot_tick()
returns void language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  if not exists (
    select 1 from public.ad_autopilot_settings s where s.id = 1 and (s.mode <> 'off' or public.ad_trial_plan() is not null) and (
      (s.meta_account_id is not null and exists (select 1 from vault.secrets where name = 'META_ADS_TOKEN'))
      or (s.naver_customer_id is not null and exists (select 1 from vault.secrets where name = 'NAVER_SEARCHAD_KEY'))))
  then return; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return; end if;
  perform net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/ad-autopilot',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := '{"action":"tick"}'::jsonb,
    timeout_milliseconds := 120000
  );
end $$;
revoke all on function private.ad_trial_tick(), private.ad_autopilot_tick() from public, anon, authenticated;
do $$
begin
  if exists (select 1 from cron.job where jobname = 'ad_trial_guard') then perform cron.unschedule('ad_trial_guard'); end if;
  perform cron.schedule('ad_trial_guard', '23 * * * *', 'select private.ad_trial_tick()');
end $$;
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('ad-google-guard', '마케팅', 'PC', '대표', '구글 애즈에 한도 지키기 스크립트 넣기', E'광고·콘텐츠 › 자동 운영에서 스크립트 복사를 누릅니다\n구글 애즈 › 도구 › 일괄 작업 › 스크립트에 새로 붙여 넣습니다\n권한을 허용하고 빈도를 매시간으로 정합니다', '집행안이 승인된 동안 구글 비용이 광고 성과에 저절로 들어옵니다', '/ads?tab=autopilot', '2026-12-25', 1283)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path;
notify pgrst, 'reload schema';

-- 집행안의 광고: 승인 전에 꺼 둔 채 만들어 두고 승인되면 서버가 켬 (2026-12-25 대표 '너가 다하고 마지막 승인만 할 수 있게만들어, 모든것들을 동일하게 진행해')
--  켜는 곳은 ad-autopilot 의 guard 하나뿐이고, guard 는 private.ad_plan_live() 가 있을 때만 일한다.
create table if not exists public.ad_plan_ads (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.ad_plans(id),
  platform text not null check (platform in ('meta', 'naver')),
  spec jsonb not null check (jsonb_typeof(spec) = 'object'),
  status text not null default '대기' check (status in ('대기', '준비', '켜짐', '실패')),
  ids jsonb not null default '{}'::jsonb check (jsonb_typeof(ids) = 'object'),
  error text,
  launched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ad_plan_ads_plan on public.ad_plan_ads (plan_id);
alter table public.ad_plan_ads enable row level security;
revoke all on public.ad_plan_ads from anon, authenticated;
grant select on public.ad_plan_ads to authenticated;
grant select, update on public.ad_plan_ads to service_role;
create policy ad_plan_ads_admin on public.ad_plan_ads for select to authenticated using ((select public.is_admin()));

create or replace function private.ad_autopilot_call(p_action text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return; end if;
  perform net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/ad-autopilot',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := jsonb_build_object('action', p_action),
    timeout_milliseconds := 120000
  );
end $$;
-- 광고를 맡은 세션이 부름: 꺼 둔 채 만들기만 (돈이 나가지 않음)
create or replace function private.ad_plan_prepare()
returns void language sql security definer set search_path = '' as $$ select private.ad_autopilot_call('prepare') $$;

-- 승인하면 다음 정각을 기다리지 않고 바로 한도를 보고 켬
create or replace function private.ad_plan_approved()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.ad_autopilot_call('guard');
  return null;
end $$;
create or replace trigger ad_plans_approved after update of status on public.ad_plans
  for each row when (new.status = '승인' and old.status is distinct from '승인') execute function private.ad_plan_approved();
revoke all on function private.ad_autopilot_call(text), private.ad_plan_prepare(), private.ad_plan_approved() from public, anon, authenticated;
notify pgrst, 'reload schema';

-- 서버 밖 감시 /health (2026-12-20 대표 '제안 모두 실행해' — 제안 9번)
-- 깃허브 예약 감시는 깃허브가 붐비면 몇 시간씩 건너뜀(12/19~20 실제 3시간 간격). 무료 외부 감시 서비스가 5분마다 https://wkly-erp.pages.dev/health 를 부르게 한다.
-- /health 는 이 함수(p_source 'health')를 불러 '외부 감시가 실제로 돌고 있는지'를 따로 적는다 → 관리 › 대표 확인 목록 '서버 밖 감시 등록'이 저절로 '끝남'.

-- 시간마다 몇 번 불렸는지만 적는다(이번 시간 n · 지난 시간 prev_n · 마지막 성공 시각). 깃허브 감시(인자 없는 monitor_ping)와는 따로.
create or replace function public.monitor_ping(p_source text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_key text := case when p_source = 'health' then 'external_monitor_health' else null end;
  v_hour text := to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24');
begin
  if v_key is null then return 'ok'; end if;
  insert into public.app_settings (key, value, updated_at)
  values (v_key, jsonb_build_object('last_ok', now(), 'hour', v_hour, 'n', 1, 'prev_n', 0), now())
  on conflict (key) do update set
    value = case when public.app_settings.value->>'hour' = v_hour
                 then public.app_settings.value || jsonb_build_object('last_ok', now(), 'n', least(coalesce((public.app_settings.value->>'n')::int, 0) + 1, 1000))
                 else jsonb_build_object('last_ok', now(), 'hour', v_hour, 'n', 1,
                        'prev_n', case when public.app_settings.value->>'hour' = to_char((now() - interval '1 hour') at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24')
                                       then coalesce((public.app_settings.value->>'n')::int, 0) else 0 end) end,
    updated_at = now();
  return 'ok';
end $$;
revoke all on function public.monitor_ping(text) from public;
grant execute on function public.monitor_ping(text) to anon, authenticated, service_role;

-- 대표 확인 목록에 한 칸: 외부 감시가 돌고 있는지 (30분 안에 성공 + 한 시간에 6번 이상 = 손으로 한 번 연 것이 아니라 감시가 돎)
do $do$
declare d text; d2 text;
begin
  d := pg_get_functiondef('public.admin_owner_checklist'::regproc);
  if position('external_monitor_health' in d) > 0 then return; end if;
  d2 := replace(d,
    $a$    'ledger_tw_last', (select max(l.entry_date) from public.cash_ledger l where l.company = 'TW')$a$,
    $b$    'ledger_tw_last', (select max(l.entry_date) from public.cash_ledger l where l.company = 'TW'),
    'health_monitor', coalesce((select (s.value->>'last_ok')::timestamptz > now() - interval '30 minutes'
                                       and greatest(coalesce((s.value->>'n')::int, 0), coalesce((s.value->>'prev_n')::int, 0)) >= 6
                                  from public.app_settings s where s.key = 'external_monitor_health'), false)$b$);
  if d2 = d then raise exception 'admin_owner_checklist: 끼워 넣을 줄을 찾지 못했습니다'; end if;
  execute d2;
end $do$;

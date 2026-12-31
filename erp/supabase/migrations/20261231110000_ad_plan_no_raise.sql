-- 승인된 집행안이 도는 동안 자동 운영이 하루 예산을 스스로 늘리지 못하게 (2026-12-31)
--  대표 규칙 '광고 자금 집행은 최종 승인을 받은 후' — 집행안을 승인한 것은 증액을 승인한 것이 아님.
--  ad-autopilot 은 실행하기 전에 이 표에 먼저 적고, 적지 못하면 실행하지 않는다. 그래서 여기서 막으면 매체에도 가지 않는다.
--  멈춤과 예산 줄이기는 그대로 저절로 됨.
create or replace function private.ad_plan_no_raise() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from private.ad_plan_live()) then
    raise exception '집행안이 도는 동안 하루 예산은 저절로 늘리지 않습니다. 대표 승인이 필요합니다.';
  end if;
  return new;
end $$;
revoke all on function private.ad_plan_no_raise() from public, anon, authenticated;
drop trigger if exists ad_plan_no_raise on public.ad_autopilot_actions;
create trigger ad_plan_no_raise before insert on public.ad_autopilot_actions
  for each row when (new.kind = 'scale_up' and new.auto) execute function private.ad_plan_no_raise();

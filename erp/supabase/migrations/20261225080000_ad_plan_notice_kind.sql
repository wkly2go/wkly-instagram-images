-- 집행안을 올리면 알림 종류 'approval' 이 표의 허용 목록에 없어 올리기 전체가 실패하던 것 (2026-12-25 운영에서 확인) → '승인'
create or replace function private.ad_plan_put(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; u uuid;
begin
  update public.ad_plans set status = '바뀜' where status = '승인 대기';
  insert into public.ad_plans (title, total, vat, start_on, end_on, media, goal, success, creative_rules, stop_rules, tests, body, samples)
  values (btrim(p ->> 'title'), (p ->> 'total')::int, coalesce(p ->> 'vat', ''), (p ->> 'start_on')::date, (p ->> 'end_on')::date, coalesce(p -> 'media', '[]'), coalesce(p ->> 'goal', ''), coalesce(p ->> 'success', ''),
    coalesce(p ->> 'creative_rules', ''), coalesce(p ->> 'stop_rules', ''), coalesce(p -> 'tests', '[]'), coalesce(p ->> 'body', ''), coalesce(p -> 'samples', '[]')) returning id into v_id;
  for u in select id from public.profiles where role = 'admin' and active and not coalesce(is_agent, false) loop
    perform public.notify(u, '승인', '광고 집행안 승인을 기다립니다', btrim(p ->> 'title'), '/ads');
  end loop;
  return v_id;
end $$;
revoke all on function private.ad_plan_put(jsonb) from public, anon, authenticated;

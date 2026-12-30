-- 2026-12-30 받을 돈 정리 (대표 '위의 7가지 모두 개발해' — 예정일이 지난 받을 돈을 한 줄씩 정리)
-- 화면 /overdue?scope=pay 의 '받지 않음'은 수금 줄을 '취소'로 바꾼다. 그런데 평일 아침 알림이 수금은 '완료'가 아니면
-- 모두 세어, 취소한 줄도 계속 '받을 돈 N건'에 들어갔다. → 취소 · 예상 비용은 빼고, 받을 돈이 있으면 정리 화면으로 보낸다.
create or replace function public.payments_overdue_alert()
returns void language plpgsql security definer set search_path to '' as $function$
declare
  v_day date := (now() at time zone 'Asia/Seoul')::date;
  v_in integer;
  v_out integer;
  v_list text;
  r record;
begin
  if extract(isodow from v_day) > 5 then
    return;
  end if;
  select count(*) filter (where direction = '수금' and status not in ('완료', '취소')),
         count(*) filter (where direction = '지급' and status in ('대기', '예정'))
    into v_in, v_out
    from public.payments where not is_estimate and due_date < v_day;
  if v_in + v_out = 0 then
    return;
  end if;
  select string_agg(coalesce(p.payee, p.title, '') || ' (' || to_char(p.due_date, 'MM-DD') || ')', ', ') into v_list
    from (select * from public.payments
           where not is_estimate and due_date < v_day
             and (direction = '수금' and status not in ('완료', '취소') or direction = '지급' and status in ('대기', '예정'))
           order by due_date limit 8) p;
  for r in select p.id from public.profiles p where p.active and not p.is_agent and p.role = 'admin' loop
    perform public.notify(r.id, '결제', '기한 지난 결제 · 받을 돈 ' || v_in || '건 · 줄 돈 ' || v_out || '건', left(coalesce(v_list, ''), 300),
      case when v_in > 0 then '/overdue?scope=pay' else '/payments?st=late' end);
  end loop;
end;
$function$;
revoke execute on function public.payments_overdue_alert() from public, anon, authenticated;

-- 실제 결제 대장으로만 확인할 수 있는 것
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('recv-tidy', '결제 · 정산', 'PC', '대표', '밀린 받을 돈을 하나씩 정리하기',
   E'밀린 할 일 정리 화면에서 ''받을 돈''을 누릅니다.\n한 줄에서 ''아직''을 누르고 날짜를 고릅니다.\n아래 안내 글의 ''되돌리기''를 누릅니다.\n들어온 돈은 ''받음'', 받지 않을 돈은 ''받지 않음''으로 적습니다.',
   '누른 줄이 목록에서 빠지고 남은 수가 줄며, 되돌리면 같은 자리로 돌아옵니다. 결제 대장에도 같은 값이 보입니다.', '/overdue?scope=pay', '2026-12-30', 1350)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

-- 알림을 누르면 바로 그 화면으로 (2026-12-02 대표 '보고 올린거 클릭하면 바로 해당 화면으로 이동해야지')
--  결재 · 보고 알림은 그 한 건(/approvals?id=), 기한 지난 결제 알림은 결제 대장 '날짜 지남'으로. 함수 본문은 운영 것 그대로 · 주소만 바꿈.
create or replace function public.approvals_notify()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  v_kind   text := case when new.kind = '일일 보고' then '일일 보고' else '승인' end;
  v_title  text;
  v_name   text;
  r        record;
begin
  if tg_op = 'INSERT' then
    if new.status <> '대기' then
      return null;
    end if;
    select coalesce(nullif(btrim(p.name), ''), '누군가') into v_name from public.profiles p where p.id = new.requested_by;
    v_title := new.title || ' · ' || coalesce(nullif(new.kind, ''), '결재');
    if new.approver_id is not null then
      if new.approver_id is distinct from new.requested_by then
        perform public.notify(new.approver_id, v_kind, v_title, coalesce(v_name, '누군가') || ' 요청', '/approvals?id=' || new.id);
      end if;
    else
      for r in
        select p.id from public.profiles p
        where p.role = 'admin' and p.active and not p.is_agent and p.id is distinct from new.requested_by
      loop
        perform public.notify(r.id, v_kind, v_title, coalesce(v_name, '누군가') || ' 요청', '/approvals?id=' || new.id);
      end loop;
    end if;
  elsif old.status in ('대기', '승인')
        and new.status in ('승인', '반려')
        and new.status is distinct from old.status
        and new.requested_by is distinct from new.decided_by then
    select coalesce(nullif(btrim(p.name), ''), '누군가') into v_name from public.profiles p where p.id = new.decided_by;
    v_title := new.title || ' · ' || case
                 when new.status = '반려' and old.status = '승인' then '승인 후 반려됨'
                 when new.status = '반려' then '반려됨'
                 when new.kind = '일일 보고' then '확인됨'
                 else '승인됨'
               end;
    perform public.notify(
      new.requested_by, '승인', v_title,
      coalesce(nullif(btrim(new.decision_comment), ''), coalesce(v_name, '누군가') || '님이 처리했어요'),
      '/approvals?view=mine&id=' || new.id
    );
  end if;
  return null;
end;
$function$;

create or replace function public.payments_overdue_alert()
 returns void language plpgsql security definer set search_path to ''
as $function$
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
  select count(*) into v_in from public.payments where direction = '수금' and status <> '완료' and due_date < v_day;
  select count(*) into v_out from public.payments where direction = '지급' and status in ('대기', '예정') and due_date < v_day;
  if v_in + v_out = 0 then
    return;
  end if;
  select string_agg(coalesce(p.payee, p.title, '') || ' (' || to_char(p.due_date, 'MM-DD') || ')', ', ') into v_list
    from (select * from public.payments where status <> '완료' and due_date < v_day and (direction = '수금' or status in ('대기', '예정')) order by due_date limit 8) p;
  for r in select p.id from public.profiles p where p.active and not p.is_agent and p.role = 'admin' loop
    perform public.notify(r.id, '결제', '기한 지난 결제 · 받을 돈 ' || v_in || '건 · 줄 돈 ' || v_out || '건', left(coalesce(v_list, ''), 300), '/payments?st=late');
  end loop;
end;
$function$;

-- 이미 와 있는 결재 알림(최근 60일)도 그 한 건으로
update public.notifications n
   set link = '/approvals?id=' || a.id
  from public.approvals a
 where n.link = '/approvals' and n.created_at > now() - interval '60 days'
   and a.created_at between n.created_at - interval '5 seconds' and n.created_at + interval '5 seconds'
   and n.title like replace(replace(a.title, '%', '\%'), '_', '\_') || ' · %';

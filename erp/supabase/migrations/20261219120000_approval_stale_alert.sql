-- 2026-12-19 타사 장점 B4: 결재 · 신청이 3일 넘게 기다리면 결재할 사람에게 다시 알림 · 미출근 알림은 공휴일을 건너뜀
-- (미출근 알림 자체는 원래 있음: 출근 기준 + 30분 뒤 본인 · 관리자)

create or replace function private.approval_stale_tick(p_dry boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_day date := (v_now at time zone 'Asia/Seoul')::date;
  v_sent integer := 0;
  v_rows jsonb := '[]'::jsonb;
  r record;
begin
  -- 미리보기(p_dry)는 아무것도 보내지 않으므로 주말 · 공휴일에도 계산해 보여 줌
  if not p_dry and (extract(isodow from v_day) > 5 or exists (select 1 from public.acct_holidays h where h.day = v_day)) then
    return jsonb_build_object('skipped', 'weekend or holiday');
  end if;
  for r in
    with admins as (
      select p.id from public.profiles p where p.active and not p.is_agent and p.role = 'admin'
    ), stale as (
      -- 결재: 결재자가 정해져 있으면 그 사람, 없으면 관리자
      select coalesce(ap.id, ad.id) as user_id, 'approval'::text as k, a.id::text as ref, a.title, a.created_at
      from public.approvals a
      left join public.profiles ap on ap.id = a.approver_id and ap.active and not ap.is_agent
      left join admins ad on ap.id is null
      where a.status = '대기' and a.created_at < v_now - interval '3 days'
      union all
      select ad.id, 'leave', l.id::text, pr.name || ' ' || l.kind || ' 신청', l.created_at
      from public.leave_records l
      join public.profiles pr on pr.id = l.profile_id
      cross join admins ad
      where l.status = '신청' and l.created_at < v_now - interval '3 days'
      union all
      select ad.id, 'plan', w.id::text, pr.name || ' ' || w.kind || ' 신청 (' || to_char(w.day, 'MM.DD') || ')', w.created_at
      from public.work_plans w
      join public.profiles pr on pr.id = w.user_id
      cross join admins ad
      where w.status = '대기' and w.created_at < v_now - interval '3 days' and w.day >= v_day - 31
    ), ranked as (
      select s.*, row_number() over (partition by s.user_id order by s.created_at) as rn
      from stale s where s.user_id is not null
    )
    select x.user_id,
           count(*) as n,
           count(*) filter (where x.k = 'approval') as n_appr,
           count(*) filter (where x.k = 'leave') as n_leave,
           count(*) filter (where x.k = 'plan') as n_plan,
           (array_agg(x.ref order by x.created_at) filter (where x.k = 'approval'))[1] as first_appr,
           string_agg('· ' || left(x.title, 60) || ' · ' || (v_day - (x.created_at at time zone 'Asia/Seoul')::date) || '일째', E'\n' order by x.created_at) filter (where x.rn <= 5) as lines
    from ranked x
    group by x.user_id
  loop
    -- 같은 사람에게 사흘에 한 번만
    if exists (select 1 from public.notifications n where n.user_id = r.user_id and n.title like '3일 넘게 기다리는 결재%' and n.created_at > v_now - interval '70 hours') then
      continue;
    end if;
    v_rows := v_rows || jsonb_build_object('user', r.user_id, 'n', r.n, 'approval', r.n_appr, 'leave', r.n_leave, 'plan', r.n_plan, 'lines', r.lines);
    if not p_dry then
      perform public.notify(
        r.user_id, '승인',
        '3일 넘게 기다리는 결재 · 신청 ' || r.n || '건',
        r.lines || case when r.n > 5 then E'\n' || '외 ' || (r.n - 5) || '건' else '' end,
        case when r.first_appr is not null then '/approvals?id=' || r.first_appr else '/my' end);
      v_sent := v_sent + 1;
    end if;
  end loop;
  return jsonb_build_object('sent', v_sent, 'targets', v_rows);
end;
$$;
revoke all on function private.approval_stale_tick(boolean) from public, anon, authenticated;

select cron.schedule('approval_stale', '12 0 * * 1-5', 'select private.approval_stale_tick()');

-- 미출근 알림: 공휴일에는 보내지 않음 (나머지는 그대로)
create or replace function public.attendance_absent_alert()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_now timestamp := now() at time zone 'Asia/Seoul';
  v_day date := v_now::date;
  v_names text := '';
  v_count integer := 0;
  r record;
begin
  if extract(isodow from v_day) > 5 or v_now::time < private.setting_time('work_start', '10:00') + interval '30 minutes' then
    return 0;
  end if;
  if exists (select 1 from public.acct_holidays h where h.day = v_day) then
    return 0;
  end if;
  if exists (select 1 from public.app_settings where key = 'absent_alert_day' and value #>> '{}' = v_day::text) then
    return 0;
  end if;
  insert into public.app_settings (key, value) values ('absent_alert_day', to_jsonb(v_day::text))
  on conflict (key) do update set value = excluded.value, updated_at = now();
  for r in
    select p.id, p.name from public.profiles p
    where p.active and not p.is_agent
      and not exists (select 1 from public.attendance a where a.user_id = p.id and a.day = v_day)
      and not exists (select 1 from public.leave_records l where l.profile_id = p.id and l.status = '승인' and v_day between l.start_date and l.end_date)
  loop
    perform public.notify(r.id, '알람', '출근 기록이 없습니다', '출근 기준 ' || to_char(private.setting_time('work_start', '10:00'), 'HH24:MI') || ' · PC 프로그램을 켜거나 휴대폰으로 출근 체크해 주세요', '/');
    v_names := v_names || case when v_count > 0 then ', ' else '' end || r.name;
    v_count := v_count + 1;
  end loop;
  if v_count > 0 then
    for r in select p.id from public.profiles p where p.active and not p.is_agent and p.role = 'admin' loop
      perform public.notify(r.id, '알람', '미출근 ' || v_count || '명', left(v_names, 300), '/team?tab=attendance');
    end loop;
  end if;
  return v_count;
end;
$function$;

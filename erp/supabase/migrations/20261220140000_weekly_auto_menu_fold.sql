-- 주간 보고는 '제출' 없이 자동 취합 · 메뉴 접기 설정 (2026-12-20 대표 '제안 모두 실행해' — 관리자 보고서 '인트라넷 제안 (12/20)' 5번)
-- 잰 것: 60일 동안 자동 초안 25건 · 제출 0건 · 팀원에게 간 '주간 보고 초안이 준비됐습니다' 알림 25건 중 읽음 2건.
-- ① 금요일 16:30 자동 채움은 그대로(팀원 알림은 끔) ② 월요일 09:10 지난주 것을 한 번 더 새로 채운 뒤(사람이 고친 것은 그대로)
--    대표에게만 취합본 알림 — 제출 여부를 세지 않음 ③ 능력 지표의 '주간 보고 제출'은 '주간 보고 확인'(취합본을 읽었거나 사람이 고친 횟수)으로
-- ④ 메뉴 접기: 관리자가 고른 메뉴를 모두의 왼쪽 메뉴에서 '접어 둔 메뉴' 묶음으로 (없애지 않음)

-- 한 주의 보고를 업무 일지 · 끝낸 할 일 · 다음 주 할 일로 채움. 사람이 적거나 고친 보고는 건드리지 않는다.
-- p_refresh 면 자동으로 채운 뒤 아무도 손대지 않은 것만 새 내용으로 다시 채움(금요일 저녁 ~ 주말 기록 반영).
create or replace function private.weekly_report_build(p_mon date, p_dry boolean, p_refresh boolean)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_mon date := p_mon;
  u record; v_sum text; v_plan text; v_logs int; v_proj int; v_done int; v_lines text; v_done_list text; v_late text; n int := 0;
begin
  for u in select p.id, p.name from public.profiles p
           where p.active and not p.is_agent and coalesce(p.title, '') <> '대표' loop
    if exists (select 1 from public.weekly_reports w where w.user_id = u.id and w.week_start = v_mon
                 and (w.submitted_at is not null or coalesce(btrim(w.summary), '') <> '' or coalesce(btrim(w.next_plan), '') <> '')
                 and not (p_refresh and w.submitted_at is null and w.auto_draft_at is not null
                          and w.updated_at <= w.auto_draft_at + interval '10 seconds')) then
      continue;
    end if;
    select count(*), count(distinct l.project_id) into v_logs, v_proj
      from public.work_logs l where l.user_id = u.id and l.log_date between v_mon and v_mon + 6;
    select count(*) into v_done from public.tasks t
     where coalesce(t.assignee_id, t.created_by) = u.id and t.status = '완료'
       and (t.completed_at at time zone 'Asia/Seoul')::date between v_mon and v_mon + 6;
    -- 프로젝트별 한 줄: '연번 이름 — n건: 내용 / 내용 / 내용'
    select string_agg(line, E'\n' order by cnt desc) into v_lines from (
      select count(*) cnt,
             '· ' || coalesce(nullif(concat_ws(' ', pr.code, pr.name), ''), '프로젝트 없음') || ' — ' || count(*) || '건: '
               || left(string_agg(left(regexp_replace(l.content, '\s+', ' ', 'g'), 40), ' / ' order by l.log_date desc, l.created_at desc), 150) as line
      from public.work_logs l left join public.projects pr on pr.id = l.project_id
      where l.user_id = u.id and l.log_date between v_mon and v_mon + 6
      group by pr.id, pr.code, pr.name
      order by count(*) desc limit 8) x;
    select string_agg(left(t.title, 40), ', ') into v_done_list from (
      select t.title from public.tasks t
      where coalesce(t.assignee_id, t.created_by) = u.id and t.status = '완료'
        and (t.completed_at at time zone 'Asia/Seoul')::date between v_mon and v_mon + 6
      order by t.completed_at desc limit 6) t;
    v_sum := '이번 주 기록 ' || v_logs || '건 · 프로젝트 ' || v_proj || '곳 · 끝낸 할 일 ' || v_done || '건'
      || coalesce(E'\n' || v_lines, '')
      || case when v_done_list is not null then E'\n끝낸 할 일: ' || v_done_list || case when v_done > 6 then ' 외 ' || (v_done - 6) || '건' else '' end else '' end;
    -- 다음 주 계획: 다음 주까지 마감인 내 할 일 + 지연
    select string_agg('· ' || left(t.title, 50) || coalesce(' (' || to_char(t.due_date, 'MM.DD') || coalesce(' · ' || pr.code, '') || ')', ''), E'\n' order by t.due_date nulls last) into v_plan from (
      select t.* from public.tasks t
      where coalesce(t.assignee_id, t.created_by) = u.id and t.status <> '완료'
        and t.due_date between v_mon + 7 and v_mon + 13
      order by t.due_date limit 8) t left join public.projects pr on pr.id = t.project_id;
    select string_agg(left(t.title, 40) || ' (' || to_char(t.due_date, 'MM.DD') || ')', ', ') into v_late from (
      select t.title, t.due_date from public.tasks t
      where coalesce(t.assignee_id, t.created_by) = u.id and t.status <> '완료' and t.due_date < v_mon + 7
      order by t.due_date limit 5) t;
    v_plan := nullif(concat_ws(E'\n', v_plan, case when v_late is not null then '지연 · 이번 주에 못 끝낸 일: ' || v_late end), '');
    if v_logs = 0 and v_done = 0 and v_plan is null then continue; end if;
    n := n + 1;
    if p_dry then continue; end if;
    insert into public.weekly_reports (user_id, week_start, summary, next_plan, auto_draft_at, updated_at)
    values (u.id, v_mon, left(v_sum, 4000), nullif(left(coalesce(v_plan, ''), 4000), ''), now(), now())
    on conflict (user_id, week_start) do update
      set summary = excluded.summary, next_plan = excluded.next_plan, auto_draft_at = now(), updated_at = now()
      where public.weekly_reports.submitted_at is null
        and ((coalesce(btrim(public.weekly_reports.summary), '') = '' and coalesce(btrim(public.weekly_reports.next_plan), '') = '')
             or (p_refresh and public.weekly_reports.auto_draft_at is not null
                 and public.weekly_reports.updated_at <= public.weekly_reports.auto_draft_at + interval '10 seconds'));
  end loop;
  return n;
end $$;
revoke all on function private.weekly_report_build(date, boolean, boolean) from public, anon, authenticated;

-- 금요일 16:30 (cron wkly_weekly_report_drafts): 이번 주 것을 채움 — 팀원 알림은 보내지 않음
create or replace function private.weekly_report_drafts(p_dry boolean default false)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  return private.weekly_report_build(v_today - ((extract(isodow from v_today)::int) - 1), p_dry, false);
end $$;

-- 월요일 09:10 (cron wkly_weekly_report_monday): 지난주 것을 새로 채우고 대표에게만 취합본 — 제출 여부는 세지 않음
create or replace function private.weekly_report_monday()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_mon date := v_today - ((extract(isodow from v_today)::int) - 1) - 7;
  v_n int; v_body text; r record;
begin
  perform private.weekly_report_build(v_mon, false, true);
  select count(*), string_agg(x.line, E'\n' order by x.logs desc, x.name) into v_n, v_body from (
    select p.name, a.logs,
           '· ' || p.name || ' — 기록 ' || a.logs || '건 · 끝낸 일 ' || a.done || '건 · 기록한 날 ' || a.days || '/5' as line
    from public.profiles p
    cross join lateral (
      select (select count(*) from public.work_logs l where l.user_id = p.id and l.log_date between v_mon and v_mon + 6) as logs,
             (select count(distinct l.log_date) from public.work_logs l where l.user_id = p.id and l.log_date between v_mon and v_mon + 4) as days,
             (select count(*) from public.tasks t where coalesce(t.assignee_id, t.created_by) = p.id and t.status = '완료'
                and (t.completed_at at time zone 'Asia/Seoul')::date between v_mon and v_mon + 6) as done) a
    where p.active and not p.is_agent and coalesce(p.title, '') <> '대표') x;
  if coalesce(v_n, 0) = 0 then return; end if;
  for r in select p.id from public.profiles p where p.active and not p.is_agent and p.role = 'admin' and p.title = '대표' loop
    perform public.notify(r.id, '일일 보고',
      '지난주 주간 보고 취합 · ' || to_char(v_mon, 'MM.DD') || '~' || to_char(v_mon + 4, 'MM.DD'),
      left('■ 팀원별 (업무 일지에서 자동으로 모음 · 제출 없음)' || E'\n' || v_body || E'\n' || '이름을 고르면 프로젝트별 내용과 다음 주 계획이 열립니다.', 1000),
      '/team?tab=weekly&week=' || v_mon);
  end loop;
end $$;

-- 능력 지표 › 실사용 › 쓰이는 기능 21번: '주간 보고 제출'(없앤 단계) → '주간 보고 확인'
--   = 지난 30일에 대표가 취합본 알림을 직접 읽은 횟수 + 팀원이 자동으로 채워진 보고를 고친 횟수. 점수 규칙(10건 1점 · 1~9건 0.5점 · 0건 0점)은 그대로.
do $do$
declare d text; d2 text;
begin
  d := pg_get_functiondef('private.capability_measure'::regproc);
  if position('주간 보고 확인' in d) > 0 then return; end if;
  d2 := replace(d,
    $a$(21, '주간 보고 제출', (select count(*) from public.weekly_reports where submitted_at > now() - interval '30 days')),$a$,
    $b$(21, '주간 보고 확인', (select count(*) from public.notifications where title like '지난주 주간 보고%' and read_at > now() - interval '30 days' and not read_by_system) + (select count(*) from public.weekly_reports where auto_draft_at is not null and updated_at > auto_draft_at + interval '1 minute' and updated_at > now() - interval '30 days')),$b$);
  if d2 = d then raise notice 'capability_measure: weekly line not found'; return; end if;
  execute d2;
end $do$;

-- 메뉴 접기: 관리자가 고른 메뉴 열쇠(왼쪽 메뉴의 줄)를 app_settings 'menu_folded' 에. 모든 팀원 화면이 읽어 '접어 둔 메뉴' 묶음으로 옮김.
create or replace function public.menu_fold_set(p_keys text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception '관리자만 바꿀 수 있습니다.' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_keys), 0) > 40
     or exists (select 1 from unnest(coalesce(p_keys, '{}'::text[])) k where k is null or k !~ '^[A-Za-z]{2,30}$') then
    raise exception '메뉴 이름이 올바르지 않습니다.' using errcode = '22023';
  end if;
  -- '관리'는 접지 않는다(접으면 이 설정을 되돌릴 자리가 숨음)
  insert into public.app_settings (key, value, updated_by, updated_at)
  values ('menu_folded',
          coalesce((select jsonb_agg(k order by k) from (select distinct k from unnest(coalesce(p_keys, '{}'::text[])) k where k <> 'admin') s), '[]'::jsonb),
          (select auth.uid()), now())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
end $$;
revoke all on function public.menu_fold_set(text[]) from public, anon;
grant execute on function public.menu_fold_set(text[]) to authenticated;

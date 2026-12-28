-- 개인 일정을 회사 일정(할 일)으로 바꾸기 (2026-12-28 대표 '개인일정을 회사 일정으로 변경 가능하게') — task_to_personal 의 반대
-- 할 일 만들기와 개인 일정 지우기를 한 번에. 권한은 부른 사람 그대로(security invoker) — 자기 개인 일정만 보이고 지워진다.
create or replace function public.personal_to_task(p_event uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  v_me uuid := (select auth.uid());
  e public.personal_events;
  v_id uuid;
begin
  select * into e from public.personal_events where id = p_event and user_id = v_me for update;
  if e.id is null then
    raise exception '개인 일정을 찾지 못했습니다.';
  end if;
  insert into public.tasks (title, assignee_id, created_by, start_date, due_date, memo, status)
  values (
    case when e.start_time is null then e.title else to_char(e.start_time, 'HH24:MI') || ' ' || e.title end,
    v_me, v_me, case when e.start_date < e.end_date then e.start_date end, e.end_date, e.memo,
    case when e.done then '완료' else '할 일' end
  )
  returning id into v_id;
  delete from public.personal_events where id = e.id;
  return v_id;
end;
$fn$;

revoke execute on function public.personal_to_task(uuid) from public, anon;
grant execute on function public.personal_to_task(uuid) to authenticated;

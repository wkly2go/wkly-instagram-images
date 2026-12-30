-- 할 일을 개인 일정으로 바꾸기 (2026-12-28 대표 '개인일정 쓰기는 업무일지에 포함하지말고')
-- 할 일을 진행 중 · 완료로 바꾸면 그날 업무 일지에 '제목 — 완료' 줄이 저절로 적힌다. 그 할 일을 '개인으로' 바꿔도
-- 이 줄은 남아 팀 모두에게 보였다 → 개인 일정 만들기 · 저절로 적힌 줄 지우기 · 할 일 지우기를 한 번에 한다.
-- 사람이 직접 쓰거나 고친 일지는 지우지 않는다. 권한은 부른 사람 그대로(security invoker) — 자기 담당 할 일만.
create or replace function public.task_to_personal(p_task uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  v_me uuid := (select auth.uid());
  t public.tasks;
  v_from date;
  v_to date;
  v_id uuid;
  v_title text;
begin
  select * into t from public.tasks where id = p_task for update;
  if t.id is null then
    raise exception '할 일을 찾지 못했습니다.';
  end if;
  if v_me is null or t.assignee_id is distinct from v_me then
    raise exception '내가 담당인 할 일만 개인 일정으로 바꿀 수 있습니다.';
  end if;
  v_title := left(btrim(t.title), 300);
  v_from := coalesce(t.start_date, t.due_date, (now() at time zone 'Asia/Seoul')::date);
  v_to := greatest(coalesce(t.due_date, v_from), v_from);
  insert into public.personal_events (user_id, title, start_date, end_date, start_time, memo, done)
  values (v_me, btrim(t.title), v_from, v_to, null, t.memo, t.status = '완료')
  returning id into v_id;
  delete from public.work_logs
  where task_id = t.id and user_id = v_me and content in (v_title || ' — 완료', v_title || ' — 진행 중');
  delete from public.tasks where id = t.id;
  return v_id;
end;
$fn$;

revoke execute on function public.task_to_personal(uuid) from public, anon;
grant execute on function public.task_to_personal(uuid) to authenticated;

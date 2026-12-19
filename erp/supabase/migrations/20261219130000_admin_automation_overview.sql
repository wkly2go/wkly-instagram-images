-- 2026-12-19 타사 장점 B7: '자동으로 도는 일' 화면 — 예약 작업 · 영업 맥박 단계가 언제 돌고 마지막에 어떻게 끝났는지 (관리자 · 읽기만)
create or replace function public.admin_automation_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  if not public.is_admin() then
    raise exception '관리자만 볼 수 있습니다.' using errcode = '42501';
  end if;
  with last as (
    select distinct on (d.jobid) d.jobid, d.status, d.start_time, d.end_time, d.return_message
    from cron.job_run_details d
    order by d.jobid, d.runid desc
  ), day as (
    select d.jobid, count(*) as runs, count(*) filter (where d.status = 'failed') as fails
    from cron.job_run_details d
    where d.start_time > now() - interval '24 hours'
    group by d.jobid
  )
  select jsonb_build_object(
    'at', now(),
    'jobs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', j.jobname, 'schedule', j.schedule, 'active', j.active,
        'last_status', l.status, 'last_start', l.start_time,
        'last_ms', case when l.end_time is not null then round(extract(epoch from l.end_time - l.start_time) * 1000) end,
        'last_note', case when l.status = 'failed' then left(l.return_message, 160) end,
        'runs_24h', coalesce(c.runs, 0), 'fails_24h', coalesce(c.fails, 0)) order by j.jobname)
      from cron.job j
      left join last l on l.jobid = j.jobid
      left join day c on c.jobid = j.jobid), '[]'::jsonb),
    'steps', coalesce((
      select jsonb_agg(jsonb_build_object(
        'step', s.step, 'label', s.label, 'every_min', s.every_min, 'at_hours', s.at_hours, 'at_minutes', s.at_minutes, 'at_dow', s.at_dow,
        'enabled', s.enabled, 'last_ok', s.last_ok, 'last_error_at', s.last_error_at, 'fails', s.consecutive_fails, 'last_ms', s.last_ms) order by s.enabled desc, s.step)
      from private.sales_ops_steps s), '[]'::jsonb),
    'agents', (select jsonb_build_object('n', count(*), 'on', count(*) filter (where a.enabled)) from public.api_agents a)
  ) into v;
  return v;
end;
$$;
revoke all on function public.admin_automation_overview() from public, anon;
grant execute on function public.admin_automation_overview() to authenticated;

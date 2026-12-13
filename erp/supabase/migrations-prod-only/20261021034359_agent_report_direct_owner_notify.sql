-- 2026-10-21 대표 지시: 팀장 AI 폐지, 각 AI가 사람 담당자에게 직접 보고
create or replace function private.agent_report_notify()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  r record;
  v_owner_name text := btrim(regexp_replace(new.job_name, '^.*·', ''));
  v_names text[];
  v_is_fail boolean := new.verdict in ('실패', '일부 실패');
begin
  if not (tg_op = 'INSERT' or old.verdict is distinct from new.verdict) then
    return null;
  end if;
  -- 1) 담당자 직접 보고 (모든 판정)
  v_names := array[v_owner_name];
  if new.job_name like '%견적·마감재%' then v_names := v_names || '김정연'; end if;
  if new.job_name like '%입찰·시장조사%' then v_names := v_names || '이채원'; end if;
  for r in select p.id, p.role from public.profiles p
           where p.active and not p.is_agent and p.name = any (v_names) loop
    perform public.notify(r.id, 'AI 보고',
      case when v_is_fail then '⚠ ' else '' end || '[AI 보고] ' || new.job_name || ' · ' || coalesce(new.verdict, ''),
      coalesce(left(new.summary, 300), new.title),
      '/agents?date=' || new.report_date);
  end loop;
  -- 2) 실패·일부 실패는 관리자(대표)에게도 (담당자가 대표인 경우 중복 제외)
  if v_is_fail then
    for r in select p.id from public.profiles p
             where p.active and not p.is_agent and p.role = 'admin' and not (p.name = any (v_names)) loop
      perform public.notify(r.id, '시스템', '⚠ AI 에이전트 ' || new.verdict || ' · ' || new.job_name,
        coalesce(left(new.summary, 300), new.title), '/agents?date=' || new.report_date);
    end loop;
  end if;
  return null;
end;
$function$;;


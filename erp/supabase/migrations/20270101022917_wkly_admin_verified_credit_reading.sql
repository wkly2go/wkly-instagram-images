-- 관리자 화면의 크레딧 읽기 (2027-01-01 · 운영 적용됨 · 다시 실행하지 말 것)
-- 운영 기록의 원문에서 실제 잔액만 뺀 판. 원문은 운영 DB supabase_migrations 20270101022917
set local lock_timeout='4s';
do $guard$ begin
 if (select prosrc from pg_proc where oid='public.admin_console_overview()'::regprocedure) is distinct from $old$
declare
  m0 timestamptz := date_trunc('month', now() at time zone 'UTC') at time zone 'UTC';
  d14 timestamptz := (date_trunc('day', now() at time zone 'Asia/Seoul') - interval '13 days') at time zone 'Asia/Seoul';
  out jsonb;
begin
  if not public.is_admin() then raise exception '관리자만 볼 수 있습니다.' using errcode = '42501'; end if;
  select jsonb_build_object(
    'at', now(),
    'month_start', m0,
    'agents', coalesce((select jsonb_agg(jsonb_build_object(
        'code', a.code, 'name', a.name, 'group', a.group_name, 'menu', a.menu, 'model', a.model, 'enabled', a.enabled,
        'times', a.times, 'weekdays', a.weekdays, 'web_max', a.web_max, 'skills', coalesce(array_length(a.skills, 1), 0),
        'console', a.console_agent_id is not null, 'console_agent_id', a.console_agent_id, 'console_env_id', a.console_env_id,
        'owner', (select p.name from public.profiles p where p.id = a.owner_id),
        'last_run_at', a.last_run_at, 'last_status', a.last_status,
        'runs', coalesce(r.n, 0), 'usd', coalesce(r.usd, 0), 'failed', coalesce(r.bad, 0)) order by a.group_name, a.code)
      from public.api_agents a
      left join lateral (select count(*) n, round(sum(coalesce(x.usd, 0))::numeric, 3) usd, count(*) filter (where x.status not in ('완료', '진행 중', 'done', 'running', 'ok')) bad
        from public.api_agent_runs x where x.agent_id = a.id and x.started_at >= m0) r on true), '[]'::jsonb),
    'sessions', coalesce((select jsonb_agg(s) from (select jsonb_build_object(
        'id', x.id, 'code', a.code, 'name', a.name, 'started_at', x.started_at, 'finished_at', x.finished_at, 'status', x.status, 'model', x.model,
        'tokens_in', coalesce(x.input_tokens, 0) + coalesce(x.cache_read_tokens, 0) + coalesce(x.cache_write_tokens, 0), 'tokens_out', coalesce(x.output_tokens, 0),
        'web', coalesce(x.web_searches, 0), 'tools', coalesce(x.tool_calls, 0), 'usd', x.usd, 'session_id', x.session_id,
        'by_hand', x.requested_by is not null, 'error', left(coalesce(x.error, ''), 160)) s
      from public.api_agent_runs x join public.api_agents a on a.id = x.agent_id order by x.started_at desc limit 40) q), '[]'::jsonb),
    'usage', jsonb_build_object(
      'agents_usd', coalesce((select round(sum(coalesce(usd, 0))::numeric, 2) from public.api_agent_runs where started_at >= m0), 0),
      'agents_runs', (select count(*) from public.api_agent_runs where started_at >= m0),
      'other_usd', coalesce((select round(sum(coalesce(usd, 0))::numeric, 2) from public.ai_usage_log where model not like 'gpt-%' and created_at >= m0), 0),
      'other_calls', (select count(*) from public.ai_usage_log where model not like 'gpt-%' and created_at >= m0),
      'by_source', coalesce((select jsonb_agg(t) from (select jsonb_build_object('source', source, 'model', model, 'calls', count(*), 'usd', round(sum(coalesce(usd, 0))::numeric, 2),
          'tokens_in', sum(coalesce(input_tokens, 0) + coalesce(cache_read_tokens, 0) + coalesce(cache_write_tokens, 0)), 'tokens_out', sum(coalesce(output_tokens, 0))) t
        from public.ai_usage_log where model not like 'gpt-%' and created_at >= m0 group by source, model order by sum(coalesce(usd, 0)) desc limit 20) z), '[]'::jsonb),
      'by_model', coalesce((select jsonb_agg(t) from (select jsonb_build_object('model', model, 'runs', count(*), 'usd', round(sum(coalesce(usd, 0))::numeric, 2)) t
        from public.api_agent_runs where started_at >= m0 group by model order by sum(coalesce(usd, 0)) desc) z), '[]'::jsonb),
      'days', coalesce((select jsonb_agg(jsonb_build_object('day', d.day, 'usd', round((coalesce(a.usd, 0) + coalesce(u.usd, 0))::numeric, 2)) order by d.day)
        from (select generate_series(0, 13) i) g
        cross join lateral (select ((d14 at time zone 'Asia/Seoul')::date + g.i) as day) d
        left join lateral (select sum(coalesce(usd, 0)) usd from public.api_agent_runs where (started_at at time zone 'Asia/Seoul')::date = d.day) a on true
        left join lateral (select sum(coalesce(usd, 0)) usd from public.ai_usage_log where model not like 'gpt-%' and (created_at at time zone 'Asia/Seoul')::date = d.day) u on true), '[]'::jsonb)),
    'billing', jsonb_build_object(
      'credit', (select value from public.app_settings where key = 'anthropic_free_credit'),
      'agent_budget', (select value from public.app_settings where key = 'api_agent_budget'),
      'month_cap', (select value from public.app_settings where key = 'ai_month_cap_usd')),
    'secrets', coalesce((select jsonb_agg(btrim(name, E' \t') order by 1) from vault.secrets where name is not null), '[]'::jsonb),
    'dash', jsonb_build_object(
      'members', (select count(*) from public.profiles where coalesce(is_agent, false) = false and coalesce(active, true)),
      'ai_members', (select count(*) from public.profiles where coalesce(is_agent, false) and coalesce(active, true)),
      'agents_on', (select count(*) from public.api_agents where enabled),
      'agents_all', (select count(*) from public.api_agents),
      'runs_24h', (select count(*) from public.api_agent_runs where started_at > now() - interval '24 hours'),
      'runs_failed_24h', (select count(*) from public.api_agent_runs where started_at > now() - interval '24 hours' and (error is not null and error <> '')),
      'cron_failed_24h', (select count(*) from cron.job_run_details where start_time > now() - interval '24 hours' and status = 'failed'),
      'cron_jobs', (select count(*) from cron.job where active),
      'db_mb', round(pg_database_size(current_database()) / 1048576.0),
      'subs', coalesce((select jsonb_agg(jsonb_build_object('currency', currency, 'monthly', m)) from (
        select currency, round(sum(case cycle when '연' then amount / 12.0 when '월' then amount else 0 end)::numeric) m
        from public.company_subscriptions where active group by currency) s), '[]'::jsonb),
      'subs_n', (select count(*) from public.company_subscriptions where active))
  ) into out;
  return out;
end $old$ then raise exception 'console changed'; end if;
end $guard$;
alter table private.wkly_editor_policy add column console_reading jsonb;
-- (공개 저장소 판) 콘솔에서 읽은 잔액을 넣은 줄과 그 값을 확인하던 줄은 뺐다
CREATE OR REPLACE FUNCTION public.admin_console_overview()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
declare
  m0 timestamptz := date_trunc('month', now() at time zone 'UTC') at time zone 'UTC';
  d14 timestamptz := (date_trunc('day', now() at time zone 'Asia/Seoul') - interval '13 days') at time zone 'Asia/Seoul';
  out jsonb;
begin
  if not public.is_admin() then raise exception '관리자만 볼 수 있습니다.' using errcode = '42501'; end if;
  select jsonb_build_object(
    'at', now(),
    'month_start', m0,
    'agents', coalesce((select jsonb_agg(jsonb_build_object(
        'code', a.code, 'name', a.name, 'group', a.group_name, 'menu', a.menu, 'model', a.model, 'enabled', a.enabled,
        'times', a.times, 'weekdays', a.weekdays, 'web_max', a.web_max, 'skills', coalesce(array_length(a.skills, 1), 0),
        'console', a.console_agent_id is not null, 'console_agent_id', a.console_agent_id, 'console_env_id', a.console_env_id,
        'owner', (select p.name from public.profiles p where p.id = a.owner_id),
        'last_run_at', a.last_run_at, 'last_status', a.last_status,
        'runs', coalesce(r.n, 0), 'usd', coalesce(r.usd, 0), 'failed', coalesce(r.bad, 0)) order by a.group_name, a.code)
      from public.api_agents a
      left join lateral (select count(*) n, round(sum(coalesce(x.usd, 0))::numeric, 3) usd, count(*) filter (where x.status not in ('완료', '진행 중', 'done', 'running', 'ok')) bad
        from public.api_agent_runs x where x.agent_id = a.id and x.started_at >= m0) r on true), '[]'::jsonb),
    'sessions', coalesce((select jsonb_agg(s) from (select jsonb_build_object(
        'id', x.id, 'code', a.code, 'name', a.name, 'started_at', x.started_at, 'finished_at', x.finished_at, 'status', x.status, 'model', x.model,
        'tokens_in', coalesce(x.input_tokens, 0) + coalesce(x.cache_read_tokens, 0) + coalesce(x.cache_write_tokens, 0), 'tokens_out', coalesce(x.output_tokens, 0),
        'web', coalesce(x.web_searches, 0), 'tools', coalesce(x.tool_calls, 0), 'usd', x.usd, 'session_id', x.session_id,
        'by_hand', x.requested_by is not null, 'error', left(coalesce(x.error, ''), 160)) s
      from public.api_agent_runs x join public.api_agents a on a.id = x.agent_id order by x.started_at desc limit 40) q), '[]'::jsonb),
    'usage', jsonb_build_object(
      'agents_usd', coalesce((select round(sum(coalesce(usd, 0))::numeric, 2) from public.api_agent_runs where started_at >= m0), 0),
      'agents_runs', (select count(*) from public.api_agent_runs where started_at >= m0),
      'other_usd', coalesce((select round(sum(coalesce(usd, 0))::numeric, 2) from public.ai_usage_log where model not like 'gpt-%' and created_at >= m0), 0),
      'other_calls', (select count(*) from public.ai_usage_log where model not like 'gpt-%' and created_at >= m0),
      'by_source', coalesce((select jsonb_agg(t) from (select jsonb_build_object('source', source, 'model', model, 'calls', count(*), 'usd', round(sum(coalesce(usd, 0))::numeric, 2),
          'tokens_in', sum(coalesce(input_tokens, 0) + coalesce(cache_read_tokens, 0) + coalesce(cache_write_tokens, 0)), 'tokens_out', sum(coalesce(output_tokens, 0))) t
        from public.ai_usage_log where model not like 'gpt-%' and created_at >= m0 group by source, model order by sum(coalesce(usd, 0)) desc limit 20) z), '[]'::jsonb),
      'by_model', coalesce((select jsonb_agg(t) from (select jsonb_build_object('model', model, 'runs', count(*), 'usd', round(sum(coalesce(usd, 0))::numeric, 2)) t
        from public.api_agent_runs where started_at >= m0 group by model order by sum(coalesce(usd, 0)) desc) z), '[]'::jsonb),
      'days', coalesce((select jsonb_agg(jsonb_build_object('day', d.day, 'usd', round((coalesce(a.usd, 0) + coalesce(u.usd, 0))::numeric, 2)) order by d.day)
        from (select generate_series(0, 13) i) g
        cross join lateral (select ((d14 at time zone 'Asia/Seoul')::date + g.i) as day) d
        left join lateral (select sum(coalesce(usd, 0)) usd from public.api_agent_runs where (started_at at time zone 'Asia/Seoul')::date = d.day) a on true
        left join lateral (select sum(coalesce(usd, 0)) usd from public.ai_usage_log where model not like 'gpt-%' and (created_at at time zone 'Asia/Seoul')::date = d.day) u on true), '[]'::jsonb)),
    'billing', jsonb_build_object(
      'credit', (select case when coalesce(s.value->>'balance_as_of','')>=coalesce(p.console_reading->>'balance_as_of','') then s.value
           else (s.value-'grants'-'console'-'monthly_credit_usd'-'rolled_at'-'note') ||
              case when now() < '2027-02-01T00:00:00Z' then p.console_reading else p.console_reading #- '{console,org_month_used_usd}' end end
             from public.app_settings s left join private.wkly_editor_policy p on p.provider='claude' where s.key='anthropic_free_credit'),
      'agent_budget', (select value from public.app_settings where key = 'api_agent_budget'),
      'month_cap', (select value from public.app_settings where key = 'ai_month_cap_usd')),
    'secrets', coalesce((select jsonb_agg(btrim(name, E' \t') order by 1) from vault.secrets where name is not null), '[]'::jsonb),
    'dash', jsonb_build_object(
      'members', (select count(*) from public.profiles where coalesce(is_agent, false) = false and coalesce(active, true)),
      'ai_members', (select count(*) from public.profiles where coalesce(is_agent, false) and coalesce(active, true)),
      'agents_on', (select count(*) from public.api_agents where enabled),
      'agents_all', (select count(*) from public.api_agents),
      'runs_24h', (select count(*) from public.api_agent_runs where started_at > now() - interval '24 hours'),
      'runs_failed_24h', (select count(*) from public.api_agent_runs where started_at > now() - interval '24 hours' and (error is not null and error <> '')),
      'cron_failed_24h', (select count(*) from cron.job_run_details where start_time > now() - interval '24 hours' and status = 'failed'),
      'cron_jobs', (select count(*) from cron.job where active),
      'db_mb', round(pg_database_size(current_database()) / 1048576.0),
      'subs', coalesce((select jsonb_agg(jsonb_build_object('currency', currency, 'monthly', m)) from (
        select currency, round(sum(case cycle when '연' then amount / 12.0 when '월' then amount else 0 end)::numeric) m
        from public.company_subscriptions where active group by currency) s), '[]'::jsonb),
      'subs_n', (select count(*) from public.company_subscriptions where active))
  ) into out;
  return out;
end $function$;
do $test$ begin
if has_table_privilege('authenticated','private.wkly_editor_policy','select') or has_table_privilege('anon','private.wkly_editor_policy','select') then raise exception 'private'; end if;
end $test$;

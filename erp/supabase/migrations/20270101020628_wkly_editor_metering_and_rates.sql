-- 협업 사용량 기록과 단가 (2027-01-01 · 운영 적용됨 · 다시 실행하지 말 것)
-- 운영 기록의 원문에서 실제 잔액과 지난 자료 고치기만 뺀 판. 원문은 운영 DB supabase_migrations 20270101020628
set local lock_timeout='4s';
insert into public.ai_model_rates(model,input_usd,output_usd,cache_read_usd,cache_write_usd,note)
select model,0.75,4.50,0.075,0,'OpenAI • standard text / 1M tokens • 2027-01-01'
from (values ('gpt-5.4-mini-2026-03-17'),('gpt-5.4-mini')) v(model)
on conflict(model) do update set input_usd=excluded.input_usd,output_usd=excluded.output_usd,
cache_read_usd=excluded.cache_read_usd,cache_write_usd=excluded.cache_write_usd,note=excluded.note;
alter table public.ai_usage_log alter column usd type numeric(16,9);
create table private.wkly_rate_audit_20270101 (
 usage_id bigint primary key, old_usd numeric not null, new_usd numeric not null, adjusted_at timestamptz not null default now()
);
revoke all on private.wkly_rate_audit_20270101 from public, anon, authenticated, service_role;
alter table private.wkly_rate_audit_20270101 enable row level security;
-- (공개 저장소 판) 2026년 10~12월 사용 기록의 단가를 한 번 바로잡은 부분은 뺐다. 지난 자료에만 하는 일이라 새로 만들 때는 할 것이 없다
-- 그 뒤의 함수와 표는 운영과 같다
CREATE OR REPLACE FUNCTION private.ai_budget_group(p_source text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case
    when p_source in ('wkly-draft','wkly-review','wkly-translate','wkly-check','wkly-seo','wkly-reel','wkly-facts','wkly-summary') then 'write'
    when p_source = 'wkly-copy-editor' then 'etc'
    when p_source = 'agent-chat' then 'chat'
    when p_source like 'video-%' then 'reels'
    when p_source = 'api-agents' then 'agents'
    when p_source in ('auto-writer', 'trend-cards', 'auto-make', 'backlink-writer') then 'write'
    when p_source in ('comment-reply', 'outreach') then 'reply'
    else 'etc' end
$function$
;
CREATE OR REPLACE FUNCTION public.ai_usage_record(p_source text, p_agent uuid, p_model text, p_input integer, p_output integer, p_cache_read integer, p_cache_write integer, p_web integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.ai_model_rates; v_usd numeric;
begin
  if coalesce(p_input, 0) + coalesce(p_output, 0) + coalesce(p_cache_read, 0) + coalesce(p_cache_write, 0) + coalesce(p_web, 0) = 0 then return public.ai_month_state(); end if;
  select * into r from public.ai_model_rates where model = p_model;
  if not found or r.input_usd is null or r.output_usd is null or r.cache_read_usd is null or r.cache_write_usd is null then
    raise exception 'AI model rate missing: %',left(p_model,80) using errcode='22023';
  end if;
  if least(p_input,p_output,p_cache_read,p_cache_write,p_web)<0 then raise exception 'negative token count'; end if;
  v_usd := (greatest(coalesce(p_input, 0), 0) * r.input_usd + greatest(coalesce(p_output, 0), 0) * r.output_usd
          + greatest(coalesce(p_cache_read, 0), 0) * r.cache_read_usd + greatest(coalesce(p_cache_write, 0), 0) * r.cache_write_usd) / 1000000.0
          + greatest(coalesce(p_web, 0), 0) * 0.01;
  insert into public.ai_usage_log (source, agent_id, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, web_searches, usd)
  values (left(p_source, 60), p_agent, left(p_model, 80), coalesce(p_input, 0), coalesce(p_output, 0), coalesce(p_cache_read, 0), coalesce(p_cache_write, 0), coalesce(p_web, 0), v_usd);
  -- 알림이 실패해도 사용량 기록은 남긴다
  begin perform private.ai_budget_notice(); exception when others then raise warning 'ai_budget_notice: %', sqlerrm; end;
  return public.ai_month_state() || jsonb_build_object('usage_usd',v_usd);
end $function$
;
CREATE OR REPLACE FUNCTION private.ai_budget_now()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with m as (select date_trunc('month', now() at time zone 'UTC') at time zone 'UTC' as since,
                    (date_trunc('month', now() at time zone 'UTC') + interval '1 month') at time zone 'UTC' as until),
  s as (select coalesce((select value from public.app_settings where key = 'ai_budget'), '{}'::jsonb) as v),
  w as (select coalesce(v -> 'use', '{}'::jsonb) as use from s),
  k as (select max(until) as until from (select (value ->> 'until')::timestamptz as until from public.app_settings where key = 'ai_console_block') x where until > now()),
  c as (select coalesce((v ->> 'limit_usd')::numeric, 190) as lim,
               round(coalesce((v ->> 'limit_usd')::numeric, 190) * (100 - coalesce((v ->> 'keep_pct')::numeric, 5)) / 100, 2) as cap,
               round(coalesce((v ->> 'limit_usd')::numeric, 190) * 0.99, 2) as hard,
               coalesce(v -> 'shares', '{}'::jsonb) as shares from s),
  u as materialized (
    select private.ai_budget_group(source) as g, coalesce(usd, 0) as usd, created_at as at from public.ai_usage_log, m where created_at >= m.since
    union all select 'agents', coalesce(usd, 0), started_at from public.api_agent_runs, m where started_at >= m.since
    union all select 'etc', coalesce(actual_usd, reserved_usd, 0), created_at from public.growth_ai_usage, m where created_at >= m.since),
  g as (select x.key, round(c.cap * coalesce((c.shares ->> x.key)::numeric, 0) / 100, 2) as share, x.n,
               coalesce(round((select sum(u.usd) from u where u.g = x.key), 9), 0) as spent, (select count(*) from u where u.g = x.key) as calls,
               x.key in ('reels', 'write', 'reply') as content
        from c, (values ('chat', 1), ('reels', 2), ('agents', 3), ('write', 4), ('reply', 5), ('etc', 6)) x(key, n)),
  t as (select coalesce(sum(spent), 0) as spent, coalesce(sum(greatest(share - spent, 0)) filter (where content), 0) as held from g),
  p as (select extract(epoch from now() - m.since)::numeric / 86400 as days, extract(epoch from m.until - now())::numeric / 86400 as rest,
               extract(epoch from now() - m.since)::numeric / extract(epoch from m.until - m.since)::numeric as part from m),
  -- 요즘 하루에 쓰는 돈: 최근 7일(달이 바뀐 지 얼마 안 됐으면 이번 달 지난 날)
  r as (select coalesce((select sum(u.usd) from u where u.at > now() - interval '7 days'), 0) / greatest(least(p.days, 7), 1) as day_usd from p),
  o as (select g.*, k.until is null and t.spent < c.cap and (g.spent < g.share or (t.spent < c.cap * p.part and (g.content or t.spent + t.held < c.cap))) as ok
        from g, t, c, p, k)
  select jsonb_build_object('since', m.since, 'until', m.until, 'limit', c.lim, 'cap', c.cap, 'spent', t.spent, 'pace', round(c.cap * p.part, 2),
    'day_usd', round(r.day_usd, 2), 'forecast', round(t.spent + r.day_usd * p.rest, 2),
    'runs_out', case when t.spent < c.cap and p.days >= 3 and r.day_usd > 0 and t.spent + r.day_usd * p.rest > c.cap then now() + make_interval(secs => ((c.cap - t.spent) / r.day_usd * 86400)::double precision) end,
    'blocked_until', k.until,
    'groups', (select jsonb_agg(jsonb_build_object('key', o.key, 'share', o.share, 'spent', o.spent, 'calls', o.calls, 'ok', o.ok,
      'use', case when w.use ->> o.key in ('off', 'ask') then w.use ->> o.key else 'auto' end,
      'mode', case when o.ok and o.spent >= o.share * 0.7 and o.spent > o.share * p.part then 'saver' when o.ok then 'normal'
                   when o.key = 'chat' and k.until is null and t.spent < c.hard then 'light' else 'stop' end) order by o.n) from o, w))
  from m, c, t, p, r, k
$function$
;
CREATE OR REPLACE FUNCTION public.admin_console_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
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
end $function$
;
create or replace function public.admin_ai_usage() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare st jsonb; ts timestamptz;
begin
 if not public.is_admin() then raise exception '관리자만 볼 수 있습니다.' using errcode = '42501'; end if;
 st:=public.ai_month_state(); ts:=(st->>'since')::timestamptz;
 return st || jsonb_build_object('rows',coalesce((
   with u as (
    select source,model,input_tokens+cache_read_tokens+cache_write_tokens as tin,output_tokens as tout,web_searches as web,usd from public.ai_usage_log where created_at>=ts
    union all select 'api-agents',coalesce(model,'미실행'),coalesce(input_tokens,0)+coalesce(cache_read_tokens,0)+coalesce(cache_write_tokens,0),coalesce(output_tokens,0),coalesce(web_searches,0),coalesce(usd,0) from public.api_agent_runs where started_at>=ts and (usd>0 or input_tokens>0 or output_tokens>0)
    union all select 'growth-ai',model_id,0,0,0,coalesce(actual_usd,reserved_usd,0) from public.growth_ai_usage where created_at>=ts and coalesce(actual_usd,reserved_usd,0)>0
   ) select jsonb_agg(s order by s.usd desc) from (
    select source, model,case when model like 'gpt-%' then 'OpenAI' when model like 'claude-%' then 'Anthropic' else 'Other' end as provider, count(*) calls,
     sum(tin) input_tokens,sum(tout) output_tokens,sum(web) web_searches,sum(usd) usd
    from u group by source, model
   ) s),'[]'::jsonb));
end$$;
create table private.wkly_editor_policy (
 provider text primary key, model text not null, confirmed_at timestamptz not null default now(), ends_at timestamptz not null, expires_at timestamptz not null,
 available_usd numeric not null, limit_usd numeric not null check(limit_usd>0), enabled boolean not null default true
);
-- (공개 저장소 판) 계정의 잔액과 기한을 넣은 줄은 뺐다. 이 표가 비면 ChatGPT 와 Claude 협업은 멈춘다
create table private.wkly_editor_jobs (
 id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(), provider text not null references private.wkly_editor_policy(provider),
 model text not null, source text not null, signature text not null, state text not null default 'held' check(state in ('held','done','unknown','rejected')),
 max_usd numeric not null, actual_usd numeric, request_tag text, completed_at timestamptz
);
create index wkly_editor_dedup on private.wkly_editor_jobs(signature,created_at desc);
create unique index wkly_editor_charge on private.wkly_editor_jobs(provider,request_tag) where request_tag is not null and state='done';
alter table private.wkly_editor_policy enable row level security;
alter table private.wkly_editor_jobs enable row level security;
revoke all on private.wkly_editor_policy,private.wkly_editor_jobs from public,anon,authenticated,service_role;
create function public.wkly_editor_hold(p_provider text,p_model text,p_source text,p_signature text) returns jsonb language plpgsql security definer set search_path='' as $$
declare c private.wkly_editor_policy; r public.ai_model_rates; b jsonb; held numeric; used numeric; work numeric; job uuid; maxcost numeric; spare numeric;
begin
 perform pg_advisory_xact_lock(hashtext('wkly_editor_hold'));
 select * into c from private.wkly_editor_policy where provider=p_provider and model=p_model and enabled for update;
 if not found or now()>=least(c.ends_at,c.expires_at) or c.available_usd<=0 then return jsonb_build_object('stop','credit'); end if;
 if p_source is null or p_source not in ('wkly-copy-editor','wkly-draft','wkly-review','wkly-translate','wkly-check','wkly-seo','wkly-reel','wkly-facts','wkly-summary') or coalesce(p_signature,'') !~ '^[a-f0-9]{64}$' then raise exception 'invalid job'; end if;
 if p_provider='claude' and not exists(select 1 from public.app_settings s, lateral jsonb_array_elements(s.value->'grants') g
    where s.key='anthropic_free_credit' and s.value->>'paid_allowed'='false' and (g->>'left_usd')::numeric>0 and (g->>'expires_at')::timestamptz>now()) then return jsonb_build_object('stop','credit'); end if;
 select * into r from public.ai_model_rates where model=p_model;
 if not found or r.input_usd is null or r.output_usd is null or r.cache_read_usd is null or r.cache_write_usd is null or r.input_usd<=0 or r.output_usd<=0 then return jsonb_build_object('stop','rate'); end if;
 if exists(select 1 from private.wkly_editor_jobs where signature=p_signature and
  (state in ('held','unknown') or (state='done' and created_at>now()-interval '120 seconds'))) then return jsonb_build_object('stop','duplicate'); end if;
 b:=public.ai_budget_state(p_source,true);
 if (b->>'ok')::boolean is not true then return jsonb_build_object('stop','budget','say',b->>'say'); end if;
 -- Serialized user content is limited to 16KiB, no tools or file input. Reserve additional headroom.
 maxcost:=ceil((24576*greatest(r.input_usd,r.cache_read_usd,r.cache_write_usd)+2300*r.output_usd)/100.0)/10000.0;
 select coalesce(sum(max_usd) filter(where state in ('held','unknown')),0),
  coalesce(sum(coalesce(actual_usd,max_usd)) filter(where provider=p_provider),0),
  coalesce(sum(coalesce(actual_usd,max_usd)),0)
 into held,used,work from private.wkly_editor_jobs where state<>'rejected';
 if maxcost+held+(b->>'spent')::numeric>(b->>'cap')::numeric or work+maxcost>c.limit_usd then return jsonb_build_object('stop','budget');end if;
 -- For Claude, account for other intranet usage since the console check too.
 spare:=c.available_usd;
 if p_provider='claude' then
  spare:=spare-coalesce((select sum(usd) from public.ai_usage_log where model like 'claude-%' and source not like 'wkly-%' and created_at>=c.confirmed_at),0)
   -coalesce((select sum(usd) from public.api_agent_runs where started_at>=c.confirmed_at),0)
   -coalesce((select sum(coalesce(actual_usd,reserved_usd)) from public.growth_ai_usage where created_at>=c.confirmed_at),0);
 end if;
 if used+maxcost>spare then return jsonb_build_object('stop','credit'); end if;
 insert into private.wkly_editor_jobs(provider,model,source,signature,max_usd) values(p_provider,p_model,p_source,p_signature,maxcost) returning id into job;
 return jsonb_build_object('job',job);
end$$;
create function public.wkly_editor_finish(p_job uuid,p_state text,p_tag text,p_in integer,p_out integer,p_read integer,p_write integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare j private.wkly_editor_jobs; charge numeric; s jsonb;
begin
 select * into strict j from private.wkly_editor_jobs where id=p_job for update;
 if j.state<>'held' then return jsonb_build_object('state',j.state,'usd',j.actual_usd); end if;
 if p_state='done' then
   if p_tag is null or length(p_tag)>160 or length(p_tag)<1 or p_in is null or p_out is null or p_read is null or p_write is null or least(p_in,p_out,p_read,p_write)<0 or p_in+p_read+p_write+p_out<1 then raise exception 'invalid usage'; end if;
   s:=public.ai_usage_record(j.source,null,j.model,p_in,p_out,p_read,p_write,0);
   charge:=(s->>'usage_usd')::numeric;
   if charge is null then raise exception 'missing charge'; end if;
   if charge>j.max_usd then update private.wkly_editor_policy set enabled=false where provider=j.provider;end if;
 elsif p_state not in ('unknown','rejected') then raise exception 'invalid state';end if;
 update private.wkly_editor_jobs set state=p_state,actual_usd=charge,request_tag=p_tag,completed_at=now() where id=p_job;
 return jsonb_build_object('state',p_state,'usd',charge);
end$$;
create function public.wkly_editor_totals() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception '관리자 전용' using errcode='42501';end if;
 return (select jsonb_build_object('limit',min(c.limit_usd),'until',min(c.ends_at),
 'reserved',(select coalesce(sum(max_usd),0) from private.wkly_editor_jobs where state in ('unknown','held')),
 'rows',jsonb_agg(jsonb_build_object('provider',c.provider,'model',c.model,'ready',c.enabled and least(c.ends_at,c.expires_at)>now(),
 'calls',a.calls,'usd',a.usd,'input',a.it,'cached',a.ct,'output',a.ot) order by c.provider))
 from private.wkly_editor_policy c cross join lateral (
 select count(*) calls,coalesce(sum(usd),0) usd,coalesce(sum(input_tokens+cache_read_tokens+cache_write_tokens),0) it,
 coalesce(sum(cache_read_tokens),0) ct,coalesce(sum(output_tokens),0) ot from public.ai_usage_log
 where model=c.model and source like 'wkly-%' and created_at>=c.confirmed_at) a);
end$$;
revoke execute on function public.wkly_editor_hold(text,text,text,text),public.wkly_editor_finish(uuid,text,text,integer,integer,integer,integer),public.wkly_editor_totals() from public,anon,authenticated;
grant execute on function public.wkly_editor_hold(text,text,text,text),public.wkly_editor_finish(uuid,text,text,integer,integer,integer,integer) to service_role;
grant execute on function public.wkly_editor_totals() to authenticated;

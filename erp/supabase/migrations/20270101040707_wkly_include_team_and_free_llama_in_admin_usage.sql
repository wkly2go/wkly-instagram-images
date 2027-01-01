set local lock_timeout='3s';do $guard$ begin
 if (select prosrc from pg_proc where oid='public.admin_ai_usage()'::regprocedure) is distinct from $old$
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
end$old$ then raise exception 'changed concurrently'; end if;end $guard$;
CREATE OR REPLACE FUNCTION public.admin_ai_usage()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare st jsonb; ts timestamptz;
begin
 if not public.is_admin() then raise exception '관리자만 볼 수 있습니다.' using errcode = '42501'; end if;
 st:=public.ai_month_state(); ts:=(st->>'since')::timestamptz;
 -- The legacy budget is separate. Include settled usage in reporting, not in another provider's limit.
 return st || (
   select jsonb_build_object('team_direct_usd',direct,'team_pending_usd',pending,
     'total_estimated_usd',coalesce((st->>'spent')::numeric,0)+direct)
   from (select coalesce(sum(usd) filter(where state='done'),0) direct,
    coalesce(sum(max_usd) filter(where state in ('unknown','held')),0) pending
    from private.ai_team_calls where provider<>'claude' and created_at>=ts) team
 ) || jsonb_build_object('rows',coalesce((
   with u as (
    select source,model,input_tokens+cache_read_tokens+cache_write_tokens as tin,output_tokens as tout,web_searches as web,usd from public.ai_usage_log where created_at>=ts
    union all select 'api-agents',coalesce(model,'미실행'),coalesce(input_tokens,0)+coalesce(cache_read_tokens,0)+coalesce(cache_write_tokens,0),coalesce(output_tokens,0),coalesce(web_searches,0),coalesce(usd,0) from public.api_agent_runs where started_at>=ts and (usd>0 or input_tokens>0 or output_tokens>0)
    union all select 'growth-ai',model_id,0,0,0,coalesce(actual_usd,reserved_usd,0) from public.growth_ai_usage where created_at>=ts and coalesce(actual_usd,reserved_usd,0)>0
    union all select 'ai-team',model,coalesce(input_tokens,0),coalesce(output_tokens,0),0,usd
      from private.ai_team_calls where provider<>'claude' and created_at>=ts and state='done' and usd is not null
    union all select 'ai-team',model,coalesce(input_tokens,0),coalesce(output_tokens,0),0,0::numeric
      from private.ai_spare_calls where created_at>=ts and source='ai-team' and model like '@cf/meta/%' and ok is true and done_at is not null
   ) select jsonb_agg(s order by s.usd desc) from (
    select source, model,case when model like 'gpt-%' then 'OpenAI' when model like 'claude-%' then 'Anthropic' when model like 'gemini-%' then 'Google' when model like 'grok-%' then 'xAI' when model like 'muse-%' then 'Meta' when model like '@cf/meta/%' then 'Cloudflare (Meta Llama)' else 'Other' end as provider, count(*) calls,
     sum(tin) input_tokens,sum(tout) output_tokens,sum(web) web_searches,sum(usd) usd
    from u group by source, model
   ) s),'[]'::jsonb));
end$function$
;
do $guard$ begin if has_function_privilege('anon','public.admin_ai_usage()','EXECUTE') or not has_function_privilege('authenticated','public.admin_ai_usage()','EXECUTE') then raise exception 'permissions changed';end if;end $guard$;

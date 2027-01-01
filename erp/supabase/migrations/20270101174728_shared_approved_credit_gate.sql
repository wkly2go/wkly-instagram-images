-- No credentials, balances or account identifiers in source. Private approval is a separate, time-bound operation.
create table if not exists private.wkly_gpt_approval (
  singleton boolean primary key default true check(singleton),
  org_ref text not null check(org_ref ~ '^org-[A-Za-z0-9_-]{8,100}$'),
  project_ref text not null check(project_ref ~ '^proj_[A-Za-z0-9_-]{8,100}$'),
  promotional_usd numeric not null check(promotional_usd > 0 and promotional_usd < 1000000),
  hard_limit_usd numeric not null check(hard_limit_usd > 0 and hard_limit_usd <= promotional_usd/2),
  checked_at timestamptz not null, valid_until timestamptz not null,
  check(valid_until>checked_at and valid_until<=checked_at+interval '24 hours'),
  billing_off boolean not null default false, enabled boolean not null default false
);
alter table private.wkly_gpt_approval enable row level security;
revoke all on private.wkly_gpt_approval from public,anon,authenticated,service_role;

create or replace function private.wkly_gpt_block(team boolean) returns text
language plpgsql security definer set search_path='' as $$
declare a private.wkly_gpt_approval; p private.wkly_editor_policy; used numeric; ts timestamptz:=clock_timestamp();
begin
  select * into a from private.wkly_gpt_approval where singleton;
  if not found or not a.enabled or not a.billing_off or a.checked_at>ts or a.valid_until<=ts+interval '2 minutes' then
    return '무료 지급 잔액과 결제 차단 상태를 다시 확인해야 합니다.'; end if;
  select * into p from private.wkly_editor_policy where provider='chatgpt';
  if not found or p.enabled is not true or p.model is distinct from 'gpt-5.4-mini-2026-03-17'
    or (p.confirmed_at<=ts and p.ends_at>ts+interval '2 minutes' and p.expires_at>ts+interval '1 day'
        and p.available_usd>=a.hard_limit_usd*2 and p.limit_usd>0 and p.limit_usd<=a.hard_limit_usd) is not true then
    return 'GPT 사용 기간이나 지급 한도를 확인해 주세요.'; end if;
  if not exists(select 1 from public.ai_model_rates where model=p.model and input_usd=0.75 and output_usd=4.5 and cache_read_usd=0.075) then
    return '모델 요금 확인 전까지 요청을 보류합니다.'; end if;
  if team and (not exists(select 1 from private.ai_team_members where provider='openai' and not shared and error is null)
       or exists(select 1 from vault.secrets where name=private.ai_team_secret('openai'))) then
    return '지급 전용 연결만 허용합니다.'; end if;
  -- A single outstanding request across all entry points. No retry or release of unknown charges.
  if exists(select 1 from private.wkly_editor_jobs where provider='chatgpt' and
     (state in ('held','unknown') or (state='done' and (actual_usd is null or actual_usd<0 or actual_usd>max_usd)))) then
    return 'GPT 요청이 처리 중이거나 사용량 확인이 필요합니다.'; end if;
  select coalesce(sum(actual_usd),0) into used from private.wkly_editor_jobs where provider='chatgpt' and state='done';
  if (used+0.05<=least(p.limit_usd,a.hard_limit_usd,a.promotional_usd/2)) is not true then
    return '공동 사용 한도에 도달해 중단했습니다.'; end if;
  return null;
end $$;
revoke all on function private.wkly_gpt_block(boolean) from public,anon,authenticated,service_role;
-- Keep the existing manual editor and its independent promotion check. Never use it as a fallback.
create or replace function private.wkly_other_block() returns text
language plpgsql security definer set search_path='' as $$
declare p private.wkly_editor_policy; used numeric;
begin
  select * into p from private.wkly_editor_policy where provider='claude';
  if not found or (p.enabled and p.model='claude-haiku-5-5' and p.confirmed_at<=now() and p.ends_at>now()+interval '2 min'
      and p.expires_at>now()+interval '1 day' and p.limit_usd>0 and p.available_usd>p.limit_usd
      and (p.console_reading->>'balance_usd')::numeric>=p.available_usd) is not true
      or not exists(select 1 from public.app_settings where key='anthropic_free_credit' and value->'paid_allowed'='false'::jsonb)
      or exists(select 1 from private.wkly_editor_jobs where provider='claude' and state in ('held','unknown')) then
    return '다른 AI의 무료 크레딧을 확인해야 합니다.'; end if;
  select coalesce(sum(usd),0) into used from public.ai_usage_log where created_at>=p.confirmed_at and model like 'claude%';
  if not (used>=0 and p.available_usd-used>p.limit_usd) then return '다른 AI의 무료 잔액이 부족합니다.'; end if;
  return null;
end $$;
revoke all on function private.wkly_other_block() from public,anon,authenticated,service_role;
-- The old reservation method stays callable only by the definer. No client can skip the new checks.
revoke execute on function public.wkly_editor_hold(text,text,text,text) from public,anon,authenticated,service_role;
create or replace function public.wkly_grant_hold(p_source text,p_signature text,p_provider text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a private.wkly_gpt_approval; why text; result jsonb; team boolean:=p_source='team'; m text;
begin
  if (p_source in ('team','wkly-draft','wkly-review','wkly-summary','wkly-check','wkly-facts','wkly-reel','wkly-seo','wkly-translate','wkly-copy-editor')
    and p_signature ~ '^[a-f0-9]{64}$' and (p_provider='chatgpt' or (p_provider='claude' and not team))) is not true then
    return jsonb_build_object('stop','invalid'); end if;
  perform pg_advisory_xact_lock(hashtext('wkly_grant_hold'));
  if p_provider='chatgpt' then
    select * into a from private.wkly_gpt_approval where singleton for update;
    why:=private.wkly_gpt_block(team);
    if team and not exists(select 1 from private.ai_team_members where provider='openai' and use) then why:='GPT 참여가 꺼져 있습니다.'; end if;
    m:='gpt-5.4-mini-2026-03-17';
  else
    why:=private.wkly_other_block();
    m:='claude-haiku-5-5';
  end if;
  if why is not null then return jsonb_build_object('stop','credit','say',why); end if;
  result:=public.wkly_editor_hold(p_provider,m,case when team then 'wkly-summary' when p_source='wkly-copy-editor' then 'wkly-check' else p_source end,p_signature);
  if result->>'job' is null then return result; end if;
  if not exists(select 1 from private.wkly_editor_jobs where id=(result->>'job')::uuid and state='held' and provider=p_provider and model=m
      and max_usd>0 and (p_provider<>'chatgpt' or max_usd between 0.025 and 0.05)) then raise exception 'reservation mismatch'; end if;
  return jsonb_build_object('job',result->>'job','model',m,'org',a.org_ref,'project',a.project_ref,'valid_until',a.valid_until);
end $$;
revoke all on function public.wkly_grant_hold(text,text,text) from public,anon,authenticated;
grant execute on function public.wkly_grant_hold(text,text,text) to service_role;

create or replace function public.wkly_grant_status() returns jsonb
language plpgsql security definer set search_path='' as $$
declare summary jsonb; reason text; other_reason text; until_at timestamptz;
begin
  if public.is_admin() is not true then raise exception '관리자 전용' using errcode='42501'; end if;
  summary:=public.wkly_editor_totals();
  reason:=private.wkly_gpt_block(false);
  other_reason:=private.wkly_other_block();
  select valid_until into until_at from private.wkly_gpt_approval where singleton;
  return summary || jsonb_build_object('checkedUntil',until_at,'gptStop',reason,'otherStop',other_reason);
end $$;
revoke all on function public.wkly_grant_status() from public,anon;
grant execute on function public.wkly_grant_status() to authenticated;
create or replace function public.ai_team_status() returns jsonb language plpgsql security definer set search_path to '' as $$
declare reason text; gpt text;
begin
  if public.is_admin() is not true then raise exception '관리자만 볼 수 있습니다.' using errcode='42501'; end if;
  reason := private.ai_team_block(); gpt:=private.wkly_gpt_block(true);
  return (select jsonb_agg(jsonb_build_object('provider',m.provider,'model',case when m.provider='meta' and not k.has then 'Llama 4 Scout' when m.provider='openai' then 'gpt-5.4-mini-2026-03-17' else m.model end,
    'key',k.has,'shared',m.shared,'grant_only',m.provider='openai' and g.allowed,'free',g.allowed,'ready',g.allowed,'use',g.allowed and m.use,
    'limit',case when m.provider<>'claude' then 0 end,'spent',round(private.ai_team_spent(m.provider),4),
    'error',case when m.provider='meta' then reason when m.provider='openai' then gpt else '무료 전용 정책으로 협업에서 제외했습니다.' end,'set_at',m.set_at) order by m.sort)
    from private.ai_team_members m cross join lateral (select exists(select 1 from vault.secrets s where s.name=private.ai_team_secret(m.provider)) as has) k
    cross join lateral (select not k.has and not m.shared and ((m.provider='meta' and reason is null) or (m.provider='openai' and gpt is null)) as allowed) g);
end $$;

create or replace function public.ai_team_start(p_by uuid, p_kind text, p_question text, p_providers text[]) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_id uuid; reason text;
begin
  if (p_providers in (array['meta'],array['openai'],array['openai','meta'],array['meta','openai'])) is not true then
    return jsonb_build_object('say','무료 전용 AI만 사용할 수 있습니다. 참여자를 다시 확인하세요.');
  end if;
  perform pg_advisory_xact_lock(hashtext('ai_team_start' || p_by::text));
  if 'openai'=any(p_providers) then reason:=private.wkly_gpt_block(true); end if;
  if reason is null and 'meta'=any(p_providers) then reason:=private.ai_team_block(); end if;
  if reason is not null or (select count(*) from private.ai_team_members where provider=any(p_providers) and use)<>cardinality(p_providers) then
    return jsonb_build_object('say',coalesce(reason,'무료 AI의 참여가 꺼져 있습니다.'));
  end if;
  if exists(select 1 from public.ai_team_requests where created_by=p_by and done_at is null and created_at>now()-interval '5 minutes') then
    return jsonb_build_object('say','앞에 물은 것이 끝난 뒤에 물어 주세요.');
  end if;
  insert into public.ai_team_requests(created_by,kind,question,providers) values(p_by,p_kind,p_question,p_providers) returning id into v_id;
  return jsonb_build_object('id',v_id);
end $$;

revoke all on function public.ai_team_start(uuid,text,text,text[]) from public,anon,authenticated;
grant execute on function public.ai_team_start(uuid,text,text,text[]) to service_role;
revoke all on function public.ai_team_status() from public,anon;
grant execute on function public.ai_team_status() to authenticated;

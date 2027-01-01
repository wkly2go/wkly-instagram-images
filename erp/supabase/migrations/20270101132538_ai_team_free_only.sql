-- Team-only policy. Keep existing credentials, unrelated budgets and historic usage intact.
-- A trusted account monitor can attest a non-billable binding. No attestation means no call.
create table if not exists private.ai_team_free_proof (
  endpoint text primary key check (endpoint='wkly-erp.pages.dev/ai-spare'),
  plan text not null check (plan='workers_free'),
  overage_disabled boolean not null check (overage_disabled),
  verified_at timestamptz not null,
  valid_until timestamptz not null check (valid_until > verified_at and valid_until <= verified_at + interval '1 hour')
);
alter table private.ai_team_free_proof enable row level security;
revoke all on private.ai_team_free_proof from public, anon, authenticated;

create or replace function private.ai_team_block() returns text
language plpgsql security definer set search_path to '' as $$
declare s jsonb; mine numeric; total numeric;
begin
  if not exists(select 1 from private.ai_team_members where provider='meta' and not shared and error is null)
    or exists(select 1 from vault.secrets where name=private.ai_team_secret('meta')) then
    return '무료 전용 연결이 아닙니다.';
  end if;
  if not exists(select 1 from private.ai_team_free_proof where endpoint='wkly-erp.pages.dev/ai-spare'
    and plan='workers_free' and overage_disabled is true and verified_at<=clock_timestamp()
    and valid_until>clock_timestamp()+interval '2 minutes') then
    return '무료 전용 요금제 확인 전까지 보류합니다.';
  end if;
  s := private.ai_spare_now();
  if (s->>'on')::boolean is not true or (s->>'ok')::boolean is not true
    or (s->>'day')::numeric not between 500 and 9500 or s->>'day' is null
    or s->>'used' is null or (s->>'used')::numeric < 0 then
    return '무료 한도를 확인할 수 없어 보류합니다.';
  end if;
  -- Recount at the lock boundary. Pending/uncertain results retain a full reservation.
  select coalesce(sum(v),0), coalesce(sum(v) filter(where source='ai-team'),0)
    into total,mine from (
      select source,case when done_at is null or neurons is null or neurons<0 then 500 else neurons end v
      from private.ai_spare_calls where created_at >= date_trunc('day',clock_timestamp() at time zone 'UTC') at time zone 'UTC'
    ) a;
  if greatest(total,(s->>'used')::numeric)+500>(s->>'day')::numeric or mine+500>4500 then
    return '무료 한도 부족으로 보류합니다. 유료로 전환하지 않습니다.';
  end if;
  return null;
end $$;
revoke all on function private.ai_team_block() from public, anon, authenticated;

-- The old UI also consumes this status. Preserve visibility of saved links for connection management.
create or replace function public.ai_team_status() returns jsonb language plpgsql security definer set search_path to '' as $$
declare reason text;
begin
  if not public.is_admin() then raise exception '관리자만 볼 수 있습니다.' using errcode='42501'; end if;
  reason := private.ai_team_block();
  return (select jsonb_agg(jsonb_build_object('provider',m.provider,'model',case when m.provider='meta' and not k.has then 'Llama 4 Scout' else m.model end,
    'key',k.has,'shared',m.shared,'free',g.allowed,'ready',g.allowed,'use',g.allowed and m.use,
    'limit',case when m.provider<>'claude' then 0 end,'spent',round(private.ai_team_spent(m.provider),4),
    'error',case when m.provider='meta' then reason else '무료 전용 정책으로 협업에서 제외했습니다.' end,'set_at',m.set_at) order by m.sort)
    from private.ai_team_members m cross join lateral (select exists(select 1 from vault.secrets s where s.name=private.ai_team_secret(m.provider)) as has) k
    cross join lateral (select m.provider='meta' and not k.has and not m.shared and reason is null as allowed) g);
end $$;

create or replace function public.ai_team_start(p_by uuid, p_kind text, p_question text, p_providers text[]) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_id uuid; reason text;
begin
  if p_providers is distinct from array['meta']::text[] then
    return jsonb_build_object('say','무료 전용 AI만 사용할 수 있습니다. 참여자를 다시 확인하세요.');
  end if;
  perform pg_advisory_xact_lock(hashtext('ai_team_start' || p_by::text));
  reason := private.ai_team_block();
  if reason is not null or not exists(select 1 from private.ai_team_members where provider='meta' and use) then
    return jsonb_build_object('say',coalesce(reason,'무료 AI의 참여가 꺼져 있습니다.'));
  end if;
  if exists(select 1 from public.ai_team_requests where created_by=p_by and done_at is null and created_at>now()-interval '5 minutes') then
    return jsonb_build_object('say','앞에 물은 것이 끝난 뒤에 물어 주세요.');
  end if;
  insert into public.ai_team_requests(created_by,kind,question,providers) values(p_by,p_kind,p_question,p_providers) returning id into v_id;
  return jsonb_build_object('id',v_id);
end $$;

-- Explicitly reject all billable reservations including legacy requests and requests using newly linked keys.
create or replace function public.ai_team_hold(p_request uuid,p_provider text,p_in integer,p_out integer) returns jsonb
language sql security definer set search_path to '' as $$
  select jsonb_build_object('say','유료 AI 호출은 협업에서 차단됩니다.')
$$;

create or replace function public.ai_team_ticket() returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_ticket text; reason text;
begin
  perform pg_advisory_xact_lock(hashtext('ai_spare_open'));
  if not exists(select 1 from private.ai_team_members where provider='meta' and use) then
    return jsonb_build_object('say','무료 AI의 참여가 꺼져 있습니다.');
  end if;
  reason := private.ai_team_block();
  if reason is not null then return jsonb_build_object('say',reason); end if;
  v_ticket := encode(extensions.gen_random_bytes(24),'hex');
  insert into private.ai_spare_calls(ticket_hash,source,model) values(encode(extensions.digest(v_ticket,'sha256'),'hex'),'ai-team','@cf/meta/llama-4-scout-17b-16e-instruct');
  return jsonb_build_object('ticket',v_ticket,'free_only',true);
end $$;
revoke all on function public.ai_team_start(uuid,text,text,text[]),public.ai_team_hold(uuid,text,integer,integer),public.ai_team_ticket() from public,anon,authenticated;
grant execute on function public.ai_team_start(uuid,text,text,text[]),public.ai_team_hold(uuid,text,integer,integer),public.ai_team_ticket() to service_role;
revoke all on function public.ai_team_status() from public,anon;
grant execute on function public.ai_team_status() to authenticated;

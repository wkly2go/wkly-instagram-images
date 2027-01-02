-- 함께 만들기: 두 AI 가 맡은 일을 이어받아 한 결과물을 만든다
-- (2027-01-02 대표 '서로 검증하는 구조가 아니고 각자 잘하는 콜라보형태' · '자동으로 대화할 수 있는 구조 … 중간 검증 단계만 보고')
--  · 관리자가 한 번 시작하면 정해 둔 구간(최대 3) × 네 차례 안에서만 이어 간다. 이 표와 함수에 예약 · 트리거를 붙이지 말 것
--  · AI 를 부르는 길은 wkly_grant_hold 하나 그대로이고 출처 'talk' 만 더한다. 무료 메타 몫은 ai_team_ticket 그대로
--  · 한 번에 한 건, 하루 네 번까지. 확인 · 한도 · 잔액의 조건은 함께 묻기와 같다 (풀지 않음)
--  · 차례마다의 평가는 글 없이 개수만 남겨, 다음부터 그 일을 잘한 쪽이 맡게 한다
create table if not exists public.ai_talks (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  goal text not null check (length(goal) between 10 and 1200),
  track text not null check (track in ('wkly', 'arterior', 'general')),
  providers text[] not null check (cardinality(providers) = 2),
  seats text[] not null check (cardinality(seats) = 4),
  stages int not null check (stages between 1 and 3),
  status text not null default '진행 중' check (status in ('진행 중', '이어 가기', '완료', '멈춤', '실패')),
  turns jsonb not null default '[]',
  reports jsonb not null default '[]',
  error text,
  lease_until timestamptz,
  done_at timestamptz
);
create index if not exists ai_talks_mine on public.ai_talks (created_by, created_at desc);
alter table public.ai_talks enable row level security;
revoke all on public.ai_talks from public, anon, authenticated;
grant select, delete on public.ai_talks to authenticated;
grant all on public.ai_talks to service_role;
-- 시작한 사람(관리자)만 본다
drop policy if exists ai_talks_read on public.ai_talks;
create policy ai_talks_read on public.ai_talks for select to authenticated using (created_by = (select auth.uid()) and (select public.is_admin()));
drop policy if exists ai_talks_delete on public.ai_talks;
-- 끝난 것만 지운다 (도는 것을 지우면 '한 번에 한 건'이 풀림)
create policy ai_talks_delete on public.ai_talks for delete to authenticated using (created_by = (select auth.uid()) and (select public.is_admin()) and done_at is not null);

-- 하루에 시작한 횟수. 화면에서 작업을 지워도 남는다 (글은 두지 않음)
create table if not exists private.ai_talk_starts (
  id bigint generated always as identity primary key,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists ai_talk_starts_at on private.ai_talk_starts (created_at);
alter table private.ai_talk_starts enable row level security;
revoke all on private.ai_talk_starts from public, anon, authenticated, service_role;

-- 차례마다 도움이 됐는지. 글은 두지 않는다 (대화를 지워도 남아 다음 배정에 쓰임)
create table if not exists public.ai_talk_marks (
  talk_id uuid not null,
  seq int not null check (seq between 0 and 11),
  provider text not null check (provider in ('claude', 'openai', 'meta')),
  step text not null check (step in ('shape', 'make', 'grow', 'wrap')),
  good boolean not null,
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (talk_id, seq, created_by)
);
alter table public.ai_talk_marks enable row level security;
revoke all on public.ai_talk_marks from public, anon, authenticated;
grant select on public.ai_talk_marks to authenticated;
grant all on public.ai_talk_marks to service_role;
drop policy if exists ai_talk_marks_read on public.ai_talk_marks;
create policy ai_talk_marks_read on public.ai_talk_marks for select to authenticated using (created_by = (select auth.uid()) and (select public.is_admin()));

-- 참여할 수 있는지와 막힌 까닭. 함께 묻기의 조건을 그대로 읽기만 한다
create or replace function private.ai_talk_block(p_provider text) returns text language plpgsql security definer set search_path to '' as $$
declare why text;
begin
  why := case p_provider when 'openai' then private.wkly_gpt_block(true) when 'claude' then private.wkly_other_block() when 'meta' then private.ai_team_block() else '참여할 수 없는 AI입니다.' end;
  if why is null and not exists (select 1 from private.ai_team_members where provider = p_provider and use) then why := '참여가 꺼져 있습니다.'; end if;
  return why;
end $$;
revoke all on function private.ai_talk_block(text) from public, anon, authenticated, service_role;

create or replace function public.ai_talk_status() returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if public.is_admin() is not true then raise exception '관리자만 볼 수 있습니다.' using errcode = '42501'; end if;
  return (select jsonb_agg(jsonb_build_object('provider', p.provider, 'model', p.model, 'route', p.route, 'why', private.ai_talk_block(p.provider)) order by p.sort)
    from (values ('claude', 'claude-haiku-5-5', '지급 크레딧', 1), ('openai', 'gpt-5.4-mini-2026-03-17', '지급 크레딧', 2), ('meta', 'Llama 4 Scout', '무료', 3)) as p(provider, model, route, sort));
end $$;

-- 답 없이 남은 것을 닫는다: 시작한 지 40분이 지났거나, 하던 서버가 3분 넘게 소식이 없는 것.
-- 저절로 다시 부르지 않는다 (결과를 모르는 요청이 남아 있을 수 있어 사람이 사용 기록을 본 뒤 새로 시작)
create or replace function private.ai_talk_sweep() returns void language sql security definer set search_path to '' as $$
  update public.ai_talks set status = '멈춤', done_at = now(), lease_until = null,
    error = case when created_at <= now() - interval '40 minutes' then '시작한 지 40분이 지나 멈췄습니다.' else '서버가 답하지 않아 멈췄습니다. 사용 기록을 확인한 뒤 새로 시작해 주세요.' end
  where done_at is null and (created_at <= now() - interval '40 minutes' or (status = '진행 중' and (lease_until is null or lease_until < now() - interval '3 minutes')));
$$;
revoke all on function private.ai_talk_sweep() from public, anon, authenticated, service_role;

-- 아래는 서버 함수만 --------------------------------------------------------
create or replace function public.ai_talk_start(p_by uuid, p_goal text, p_track text, p_providers text[], p_seats text[], p_stages int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_id uuid; why text; p text;
begin
  if (length(btrim(p_goal)) between 10 and 1200 and p_track in ('wkly', 'arterior', 'general') and p_stages between 1 and 3
      and cardinality(p_providers) = 2 and p_providers[1] <> p_providers[2] and p_providers <@ array['claude', 'openai', 'meta']
      and cardinality(p_seats) = 4 and p_seats <@ p_providers and p_providers <@ p_seats) is not true then
    return jsonb_build_object('say', '과제와 참여할 AI 두 곳을 확인해 주세요.');
  end if;
  if not exists (select 1 from public.profiles where id = p_by and role = 'admin' and active and not is_agent) then
    return jsonb_build_object('say', '관리자만 쓸 수 있습니다.');
  end if;
  perform pg_advisory_xact_lock(hashtext('ai_talk_start'));
  perform private.ai_talk_sweep();
  foreach p in array p_providers loop
    why := private.ai_talk_block(p);
    if why is not null then return jsonb_build_object('say', why, 'provider', p); end if;
  end loop;
  if exists (select 1 from public.ai_talks where done_at is null)
    or exists (select 1 from public.ai_team_requests where done_at is null and created_at > now() - interval '5 minutes') then
    return jsonb_build_object('say', '앞에 맡긴 것이 끝난 뒤에 시작해 주세요.');
  end if;
  if (select count(*) from private.ai_talk_starts where created_at >= date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul') >= 4 then
    return jsonb_build_object('say', '오늘 시작할 수 있는 네 번을 다 썼습니다. 내일 다시 됩니다.');
  end if;
  insert into public.ai_talks (created_by, goal, track, providers, seats, stages, lease_until)
    values (p_by, btrim(p_goal), p_track, p_providers, p_seats, p_stages, now() + interval '170 seconds') returning id into v_id;
  insert into private.ai_talk_starts (created_by) values (p_by);
  delete from private.ai_talk_starts where created_at < now() - interval '40 days';
  return jsonb_build_object('id', v_id);
end $$;

-- 이어 가기: 앞 서버가 '이어 가기'로 넘긴 것만, 한 번에 한 곳만 잡는다
create or replace function public.ai_talk_claim(p_id uuid, p_by uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
declare r public.ai_talks;
begin
  perform pg_advisory_xact_lock(hashtext('ai_talk_start'));
  perform private.ai_talk_sweep();
  update public.ai_talks set lease_until = now() + interval '170 seconds', status = '진행 중'
    where id = p_id and created_by = p_by and done_at is null and status = '이어 가기' and (lease_until is null or lease_until < now())
    returning * into r;
  if not found then return null; end if;
  return jsonb_build_object('id', r.id, 'goal', r.goal, 'track', r.track, 'seats', to_jsonb(r.seats), 'stages', r.stages, 'turns', r.turns, 'reports', r.reports);
end $$;

-- 함께 묻기의 시작: 끝나지 않은 함께 만들기가 있으면 기다리게 한다 (ChatGPT 자리를 빼앗아 그 작업이 멈추게 됨).
-- 함께 만들기의 시작과 같은 잠금 안에서 확인하고 바로 시작하니 둘이 함께 시작되지 않는다. 함께 묻기의 조건은 ai_team_start 그대로 (고치지 않고 부르기만 함)
create or replace function public.ai_team_start_after_talk(p_by uuid, p_kind text, p_question text, p_providers text[]) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('ai_talk_start'));
  perform private.ai_talk_sweep();
  if exists (select 1 from public.ai_talks where done_at is null) then
    return jsonb_build_object('say', '함께 만들기가 끝나거나 멈춘 뒤에 물어 주세요. 길어도 시작한 지 40분이면 풀립니다.');
  end if;
  return public.ai_team_start(p_by, p_kind, p_question, p_providers);
end $$;

-- 아래는 화면(관리자) ---------------------------------------------------------
create or replace function public.ai_talk_stop(p_id uuid) returns boolean language plpgsql security definer set search_path to '' as $$
begin
  if public.is_admin() is not true then raise exception '관리자만 멈출 수 있습니다.' using errcode = '42501'; end if;
  update public.ai_talks set status = '멈춤', error = '사람이 멈췄습니다.', done_at = now(), lease_until = null
    where id = p_id and created_by = auth.uid() and done_at is null;
  return found;
end $$;

-- 평가는 그 차례를 실제로 맡은 곳과 일로만 적힌다 (화면이 보낸 값을 믿지 않음)
create or replace function public.ai_talk_mark(p_id uuid, p_seq int, p_good boolean) returns void language plpgsql security definer set search_path to '' as $$
declare t jsonb;
begin
  if public.is_admin() is not true then raise exception '관리자만 적을 수 있습니다.' using errcode = '42501'; end if;
  select turns -> p_seq into t from public.ai_talks where id = p_id and created_by = auth.uid() and p_seq between 0 and 11;
  if t is null then raise exception '그 차례를 찾지 못했습니다.' using errcode = '22023'; end if;
  if p_good is null then
    delete from public.ai_talk_marks where talk_id = p_id and seq = p_seq and created_by = auth.uid();
  else
    insert into public.ai_talk_marks (talk_id, seq, provider, step, good, created_by) values (p_id, p_seq, t ->> 'provider', t ->> 'step', p_good, auth.uid())
      on conflict (talk_id, seq, created_by) do update set good = excluded.good, created_at = now();
  end if;
end $$;

-- 일마다 누가 도움이 됐는지. 개수만 돌려준다 (서버 함수와 관리자)
create or replace function public.ai_talk_fit() returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if auth.uid() is not null and public.is_admin() is not true then raise exception '관리자만 볼 수 있습니다.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('provider', provider, 'step', step, 'good', good, 'all', total) order by provider, step)
    from (select provider, step, count(*) filter (where good) as good, count(*) as total from public.ai_talk_marks group by provider, step) m), '[]'::jsonb);
end $$;

-- 부르는 길은 그대로 하나. 출처 'talk' 에서만 두 곳이 함께 부를 수 있다 (함께 묻기 'team' 의 조건은 그대로)
create or replace function public.wkly_grant_hold(p_source text,p_signature text,p_provider text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a private.wkly_gpt_approval; why text; result jsonb; talk boolean:=p_source='talk'; team boolean:=p_source in ('team','talk'); m text;
begin
  if (p_source in ('team','talk','wkly-draft','wkly-review','wkly-summary','wkly-check','wkly-facts','wkly-reel','wkly-seo','wkly-translate','wkly-copy-editor')
    and p_signature ~ '^[a-f0-9]{64}$' and (p_provider='chatgpt' or (p_provider='claude' and p_source<>'team'))) is not true then
    return jsonb_build_object('stop','invalid'); end if;
  perform pg_advisory_xact_lock(hashtext('wkly_grant_hold'));
  if p_provider='chatgpt' then
    select * into a from private.wkly_gpt_approval where singleton for update;
    why:=private.wkly_gpt_block(team);
    if team and not exists(select 1 from private.ai_team_members where provider='openai' and use) then why:='GPT 참여가 꺼져 있습니다.'; end if;
    m:='gpt-5.4-mini-2026-03-17';
  else
    why:=private.wkly_other_block();
    if talk and not exists(select 1 from private.ai_team_members where provider='claude' and use) then why:='Claude 참여가 꺼져 있습니다.'; end if;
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

revoke all on function public.ai_talk_status(), public.ai_talk_stop(uuid), public.ai_talk_mark(uuid, int, boolean), public.ai_talk_fit() from public, anon;
grant execute on function public.ai_talk_status(), public.ai_talk_stop(uuid), public.ai_talk_mark(uuid, int, boolean) to authenticated;
grant execute on function public.ai_talk_fit() to authenticated, service_role;
revoke all on function public.ai_talk_start(uuid, text, text, text[], text[], int), public.ai_talk_claim(uuid, uuid), public.ai_team_start_after_talk(uuid, text, text, text[]) from public, anon, authenticated;
grant execute on function public.ai_talk_start(uuid, text, text, text[], text[], int), public.ai_talk_claim(uuid, uuid), public.ai_team_start_after_talk(uuid, text, text, text[]) to service_role;

-- 실사용 확인 목록: 실제 지급 크레딧으로 두 곳이 이어받는지는 사람이
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('ai-talk-live', 'AI', 'PC', '관리자', '함께 만들기에서 두 AI가 맡은 일을 이어받아 끝까지 가는지',
   E'AI 팀·비용 › ''함께 만들기''를 엽니다.\n참여할 두 곳이 ''참여 가능''인지 보고, 막혀 있으면 ''크레딧 확인''부터 적습니다.\n연락처와 돈 이야기가 없는 과제를 적고 구간 하나로 ''함께 만들기 시작''을 누릅니다.\n끝난 뒤 차례마다 ''도움 됨''이나 ''아쉬움''을 누릅니다.',
   '네 차례가 차례로 채워지고 구간 보고가 보입니다. 중간에 멈추면 어느 차례에서 왜 멈췄는지 보입니다.', '/agents?tab=make', '2027-01-02', 1109)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

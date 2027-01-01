-- 여러 회사 AI 를 잇고 함께 답하게 (2027-01-01 대표 '인트라넷에 구글, 켓지피티, 클로드,메타, 그록의 api 연결하고, 모든 ai들이 협업할 수 있는 구조를 만들어')
--  · 열쇠는 금고(AI_KEY_*)에만. 화면에는 있는지 없는지만 · 읽는 것은 서버 함수 ai-team 뿐
--  · Claude 는 지금 쓰는 한 달 한도(ai_budget)를 그대로 따르고, 나머지 회사는 회사마다 한 달 한도를 따로 둔다 (부르기 전에 가장 많이 나올 값을 잡아 두고, 끝나면 실제 값으로)
--  · 메타는 열쇠가 없으면 Cloudflare 무료 몫으로 Llama 를 쓴다 (예비 AI 와 같은 하루 9,000 안에서 4,500까지)
--  · 사람이 누를 때만 돈다. 예약 · 트리거를 붙이지 말 것

create table if not exists private.ai_team_members (
  provider text primary key check (provider in ('claude', 'openai', 'google', 'meta', 'xai')),
  sort int not null,
  model text not null,
  in_usd numeric not null check (in_usd > 0),
  out_usd numeric not null check (out_usd > 0),
  limit_usd numeric not null default 5 check (limit_usd between 0 and 200),
  use boolean not null default true,
  shared boolean not null default false,
  error text,
  set_at timestamptz
);
-- 값은 2027-01-01 에 각 회사 안내에서 확인한 100만 토큰당 정가. 무료 열쇠라도 정가로 세어 한도를 넉넉히 지킨다
insert into private.ai_team_members (provider, sort, model, in_usd, out_usd) values
  ('claude', 1, 'claude-sonnet-5-6', 2, 10),
  ('openai', 2, 'gpt-6.2-sol', 2, 10),
  ('google', 3, 'gemini-3.8-flash', 1.5, 7.5),
  ('meta', 4, 'muse-spark-1.3', 1.25, 4.25),
  ('xai', 5, 'grok-4.3', 1.25, 2.5)
on conflict (provider) do nothing;

create table if not exists public.ai_team_requests (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('opinion', 'check', 'idea')),
  question text not null check (length(question) between 2 and 12000),
  providers text[] not null,
  status text not null default '답하는 중' check (status in ('답하는 중', '서로 검토 중', '정리 중', '완료', '실패')),
  answers jsonb not null default '[]',
  merged jsonb,
  error text,
  usd numeric not null default 0,
  done_at timestamptz
);
create index if not exists ai_team_requests_mine on public.ai_team_requests (created_by, created_at desc);
alter table public.ai_team_requests enable row level security;
revoke all on public.ai_team_requests from public, anon, authenticated;
grant select, delete on public.ai_team_requests to authenticated;
grant all on public.ai_team_requests to service_role;
-- 물은 사람(관리자)만 본다
drop policy if exists ai_team_requests_read on public.ai_team_requests;
create policy ai_team_requests_read on public.ai_team_requests for select to authenticated using (created_by = (select auth.uid()) and (select public.is_admin()));
drop policy if exists ai_team_requests_delete on public.ai_team_requests;
create policy ai_team_requests_delete on public.ai_team_requests for delete to authenticated using (created_by = (select auth.uid()) and (select public.is_admin()));

create table if not exists private.ai_team_calls (
  id uuid primary key default gen_random_uuid(),
  request_id uuid references public.ai_team_requests (id) on delete set null,
  provider text not null references private.ai_team_members (provider),
  model text not null,
  created_at timestamptz not null default now(),
  state text not null default 'held' check (state in ('held', 'done', 'rejected', 'unknown')),
  max_usd numeric not null,
  usd numeric,
  input_tokens int,
  output_tokens int
);
create index if not exists ai_team_calls_month on private.ai_team_calls (provider, created_at);
create index if not exists ai_team_calls_request on private.ai_team_calls (request_id);
alter table private.ai_team_members enable row level security;
alter table private.ai_team_calls enable row level security;
revoke all on private.ai_team_members, private.ai_team_calls from public, anon, authenticated;

create or replace function private.ai_team_secret(p_provider text) returns text language sql immutable set search_path to '' as $$
  select case when p_provider in ('openai', 'google', 'meta', 'xai') then 'AI_KEY_' || upper(p_provider) end
$$;

-- 이번 달 쓴 돈 (달은 Console 처럼 UTC 1일에 바뀜). 얼마나 나왔는지 모르는 호출은 잡아 둔 값으로 친다
create or replace function private.ai_team_spent(p_provider text) returns numeric language sql stable security definer set search_path to '' as $$
  select case when p_provider = 'claude'
    then coalesce((select sum(usd) from public.ai_usage_log where source = 'ai-team' and created_at >= date_trunc('month', now() at time zone 'UTC') at time zone 'UTC'), 0)
    else coalesce((select sum(coalesce(usd, max_usd)) from private.ai_team_calls where provider = p_provider and state <> 'rejected' and created_at >= date_trunc('month', now() at time zone 'UTC') at time zone 'UTC'), 0) end
$$;

create or replace function public.ai_team_status() returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception '관리자만 볼 수 있습니다.' using errcode = '42501'; end if;
  return (select jsonb_agg(jsonb_build_object('provider', m.provider, 'model', case when m.provider = 'meta' and not k.has then 'Llama 4 Scout' else m.model end,
    'key', k.has, 'shared', m.shared, 'free', m.provider = 'meta' and not k.has, 'ready', m.provider in ('claude', 'meta') or k.has or m.shared,
    'use', m.use, 'limit', case when m.provider <> 'claude' then m.limit_usd end, 'spent', round(private.ai_team_spent(m.provider), 4), 'error', m.error, 'set_at', m.set_at) order by m.sort)
   from private.ai_team_members m cross join lateral (select exists (select 1 from vault.secrets s where s.name = private.ai_team_secret(m.provider)) as has) k);
end $$;

create or replace function public.ai_team_set(p_provider text, p_use boolean, p_limit numeric) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception '관리자만 바꿀 수 있습니다.' using errcode = '42501'; end if;
  if p_limit is not null and p_limit not between 0 and 200 then raise exception '한도는 0에서 200 사이로 적어 주세요.' using errcode = '22023'; end if;
  update private.ai_team_members set use = coalesce(p_use, use), limit_usd = coalesce(p_limit, limit_usd) where provider = p_provider;
  return public.ai_team_status();
end $$;

create or replace function public.ai_team_key_off(p_provider text) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception '관리자만 끊을 수 있습니다.' using errcode = '42501'; end if;
  delete from vault.secrets where name = private.ai_team_secret(p_provider);
  update private.ai_team_members set shared = false, error = null, set_at = null where provider = p_provider;
  return public.ai_team_status();
end $$;

-- 아래는 서버 함수만 --------------------------------------------------------
create or replace function public.ai_team_key_save(p_provider text, p_value text, p_shared boolean) returns void language plpgsql security definer set search_path to '' as $$
declare n text := private.ai_team_secret(p_provider); v_id uuid;
begin
  if n is null then raise exception 'provider'; end if;
  if coalesce(p_shared, false) then
    if p_provider <> 'openai' then raise exception 'shared'; end if;
  else
    if length(coalesce(p_value, '')) not between 20 and 400 then raise exception 'key'; end if;
    select id into v_id from vault.secrets where name = n;
    if v_id is null then perform vault.create_secret(p_value, n, 'AI 함께 묻기 (ai-team 만 읽음)'); else perform vault.update_secret(v_id, p_value); end if;
  end if;
  update private.ai_team_members set shared = coalesce(p_shared, false), error = null, set_at = now() where provider = p_provider;
end $$;

create or replace function public.ai_team_key_get(p_provider text) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('key', (select decrypted_secret from vault.decrypted_secrets where name = private.ai_team_secret(m.provider)), 'shared', m.shared, 'model', m.model, 'use', m.use, 'in_usd', m.in_usd, 'out_usd', m.out_usd)
  from private.ai_team_members m where m.provider = p_provider
$$;

create or replace function public.ai_team_problem(p_provider text, p_error text) returns void language sql security definer set search_path to '' as $$
  update private.ai_team_members set error = nullif(left(p_error, 200), '') where provider = p_provider and error is distinct from nullif(left(p_error, 200), '')
$$;

create or replace function public.ai_team_start(p_by uuid, p_kind text, p_question text, p_providers text[]) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('ai_team_start' || p_by::text));
  if exists (select 1 from public.ai_team_requests where created_by = p_by and done_at is null and created_at > now() - interval '5 minutes') then
    return jsonb_build_object('say', '앞에 물은 것이 끝난 뒤에 물어 주세요.');
  end if;
  insert into public.ai_team_requests (created_by, kind, question, providers) values (p_by, p_kind, p_question, p_providers) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

-- 부르기 전에 자리를 잡는다. 한도를 넘을 수 있으면 부르지 않는다
create or replace function public.ai_team_hold(p_request uuid, p_provider text, p_in int, p_out int) returns jsonb language plpgsql security definer set search_path to '' as $$
declare m private.ai_team_members; v_max numeric; v_id uuid;
begin
  select * into m from private.ai_team_members where provider = p_provider for update;
  if not found or p_provider = 'claude' then raise exception 'provider'; end if;
  if not m.use then return jsonb_build_object('say', '쓰지 않도록 정해 두었습니다.'); end if;
  v_max := (greatest(p_in, 0) * m.in_usd + greatest(p_out, 0) * m.out_usd) / 1000000.0;
  if private.ai_team_spent(p_provider) + v_max > m.limit_usd then return jsonb_build_object('say', '이번 달 한도에 닿아 쉽니다. 매달 1일 오전 9시에 다시 됩니다.'); end if;
  insert into private.ai_team_calls (request_id, provider, model, max_usd) values (p_request, p_provider, m.model, v_max) returning id into v_id;
  return jsonb_build_object('call', v_id);
end $$;

create or replace function public.ai_team_done(p_call uuid, p_state text, p_in int, p_out int) returns numeric language plpgsql security definer set search_path to '' as $$
declare c private.ai_team_calls; m private.ai_team_members; v_usd numeric;
begin
  select * into c from private.ai_team_calls where id = p_call and state = 'held' for update;
  if not found then return null; end if;
  select * into m from private.ai_team_members where provider = c.provider;
  v_usd := case p_state when 'done' then (greatest(p_in, 0) * m.in_usd + greatest(p_out, 0) * m.out_usd) / 1000000.0 when 'rejected' then 0 end;
  update private.ai_team_calls set state = p_state, usd = v_usd, input_tokens = p_in, output_tokens = p_out where id = p_call;
  return coalesce(v_usd, c.max_usd);
end $$;

-- 메타 Llama 는 예비 AI 와 같은 길(Cloudflare 무료 몫)로 간다. 표마다 모델을 적어 두 쓰임이 섞이지 않게
alter table private.ai_spare_calls add column if not exists model text;
create or replace function public.ai_team_ticket() returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_ticket text; s jsonb; v_mine numeric;
begin
  perform pg_advisory_xact_lock(hashtext('ai_spare_open'));
  if not (select use from private.ai_team_members where provider = 'meta') then return jsonb_build_object('say', '쓰지 않도록 정해 두었습니다.'); end if;
  s := private.ai_spare_now();
  select coalesce(sum(case when done_at is not null then neurons else 500 end), 0) into v_mine from private.ai_spare_calls
   where source = 'ai-team' and created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  if not (s ->> 'on')::boolean then return jsonb_build_object('say', '무료 AI를 쓰지 않도록 정해 두었습니다.'); end if;
  if not (s ->> 'ok')::boolean or v_mine >= 4500 then return jsonb_build_object('say', '오늘 무료 몫을 다 썼습니다. 내일 오전 9시에 다시 됩니다.'); end if;
  v_ticket := encode(extensions.gen_random_bytes(24), 'hex');
  insert into private.ai_spare_calls (ticket_hash, source, model) values (encode(extensions.digest(v_ticket, 'sha256'), 'hex'), 'ai-team', '@cf/meta/llama-4-scout-17b-16e-instruct');
  return jsonb_build_object('ticket', v_ticket);
end $$;

create or replace function public.ai_spare_use(p_ticket text) returns text language plpgsql security definer set search_path to '' as $$
declare v_id bigint; v_model text;
begin
  if p_ticket !~ '^[0-9a-f]{48}$' then return null; end if;
  update private.ai_spare_calls set used_at = now()
   where ticket_hash = encode(extensions.digest(p_ticket, 'sha256'), 'hex') and used_at is null and done_at is null and created_at > now() - interval '2 minutes' returning id, model into v_id, v_model;
  if v_id is null then return null; end if;
  return coalesce(v_model, (select value ->> 'model' from public.app_settings where key = 'ai_spare'));
end $$;

create or replace function public.ai_spare_done(p_ticket text, p_ok boolean, p_input int, p_output int, p_neurons numeric, p_note text) returns void language plpgsql security definer set search_path to '' as $$
declare s jsonb := (select value from public.app_settings where key = 'ai_spare');
begin
  update private.ai_spare_calls c set done_at = now(), ok = p_ok, input_tokens = greatest(coalesce(p_input, 0), 0), output_tokens = greatest(coalesce(p_output, 0), 0), note = nullif(left(p_note, 200), ''),
    neurons = case when p_ok and p_neurons > 0 then round(p_neurons, 2)
                   when p_ok then greatest(150, round((greatest(coalesce(p_input, 0), 0) * case when c.model is null then coalesce((s ->> 'in')::numeric, 9091) else 24545 end
                     + greatest(coalesce(p_output, 0), 0) * case when c.model is null then coalesce((s ->> 'out')::numeric, 27273) else 77273 end) / 1000000, 2))
                   when p_note ~* 'allocation|neurons' then 10000 when used_at is not null then 500 else 0 end
   where ticket_hash = encode(extensions.digest(p_ticket, 'sha256'), 'hex') and done_at is null;
end $$;

-- Claude 몫은 'AI 팀·비용'의 그 밖 묶음에서
create or replace function private.ai_budget_group(p_source text) returns text language sql immutable set search_path to '' as $$
  select case
    when p_source in ('wkly-draft','wkly-review','wkly-translate','wkly-check','wkly-seo','wkly-reel','wkly-facts','wkly-summary') then 'write'
    when p_source in ('wkly-copy-editor', 'ai-team') then 'etc'
    when p_source = 'agent-chat' then 'chat'
    when p_source like 'video-%' then 'reels'
    when p_source = 'api-agents' then 'agents'
    when p_source in ('auto-writer', 'trend-cards', 'auto-make', 'backlink-writer') then 'write'
    when p_source in ('comment-reply', 'outreach') then 'reply'
    else 'etc' end
$$;

revoke all on function private.ai_team_secret(text), private.ai_team_spent(text) from public, anon, authenticated;
revoke all on function public.ai_team_status(), public.ai_team_set(text, boolean, numeric), public.ai_team_key_off(text) from public, anon;
grant execute on function public.ai_team_status(), public.ai_team_set(text, boolean, numeric), public.ai_team_key_off(text) to authenticated;
revoke all on function public.ai_team_key_save(text, text, boolean), public.ai_team_key_get(text), public.ai_team_problem(text, text), public.ai_team_start(uuid, text, text, text[]), public.ai_team_hold(uuid, text, int, int), public.ai_team_done(uuid, text, int, int), public.ai_team_ticket() from public, anon, authenticated;
grant execute on function public.ai_team_key_save(text, text, boolean), public.ai_team_key_get(text), public.ai_team_problem(text, text), public.ai_team_start(uuid, text, text, text[]), public.ai_team_hold(uuid, text, int, int), public.ai_team_done(uuid, text, int, int), public.ai_team_ticket() to service_role;
revoke all on function public.ai_spare_use(text) from public, authenticated;
grant execute on function public.ai_spare_use(text) to anon, service_role;
revoke all on function public.ai_spare_done(text, boolean, int, int, numeric, text) from public, anon, authenticated;
grant execute on function public.ai_spare_done(text, boolean, int, int, numeric, text) to service_role;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('ai-team-keys', 'AI', 'PC', '대표', '구글 · ChatGPT · 그록 열쇠를 넣으면 함께 답하는지',
   E'외부 연결을 열고 ''AI 회사'' 칸을 봅니다.\n연결할 AI의 ''연결''을 누르고 열쇠 화면에서 만든 열쇠를 붙여 넣습니다.\nAI 팀·비용 › ''함께 묻기''에서 질문을 적고 누릅니다.',
   '연결한 AI가 각자 답하고, 서로 검토한 뒤 한 답으로 정리됩니다.', '/connect', '2027-01-01', 1344)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';

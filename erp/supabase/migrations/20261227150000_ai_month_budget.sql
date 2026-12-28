-- Claude Console 사용량을 월 한도에 맞춘다 (2026-12-27 대표 지시 '클로드 콘솔의 사용을 월 한도에 맞출 수 있게 조정해야겠어').
-- 앞서는 채팅 · 제작 500달러와 예약 AI 150달러가 따로 돌아, 둘을 합치면 Console 한도보다 커서 Console 이 먼저 멈췄다(12/27 11:43).
--  · 한도 하나(app_settings ai_budget.limit_usd = Console 에 정해 둔 값)에 모든 AI 비용을 합쳐 센다. 5%는 남겨 둔다.
--  · 달은 Console 과 같이 UTC 1일 0시(한국 1일 09시)에 바뀐다.
--  · 하는 일마다 몫(%)이 있고, 몫을 다 쓴 일은 전체가 날짜보다 앞서 쓰고 있을 때만 멈춘다(덜 쓴 몫은 다른 일이 쓴다).
-- 한도를 바꾸는 곳: AI 팀·비용 › Claude Console (관리자)

insert into public.app_settings (key, value) values ('ai_budget', '{"limit_usd": 190, "keep_pct": 5, "shares": {"chat": 35, "reels": 24, "agents": 22, "write": 13, "reply": 4, "etc": 2}}'::jsonb)
  on conflict (key) do nothing;

-- 어디서 쓴 것인지 → 몫. 모르는 이름은 '그 밖'
create or replace function private.ai_budget_group(p_source text) returns text language sql immutable set search_path to '' as $$
  select case
    when p_source = 'agent-chat' then 'chat'
    when p_source like 'video-%' then 'reels'
    when p_source = 'api-agents' then 'agents'
    when p_source in ('auto-writer', 'trend-cards', 'auto-make', 'backlink-writer') then 'write'
    when p_source in ('comment-reply', 'outreach') then 'reply'
    else 'etc' end
$$;

create or replace function private.ai_budget_now() returns jsonb language sql stable security definer set search_path to '' as $$
  with m as (select date_trunc('month', now() at time zone 'UTC') at time zone 'UTC' as since,
                    (date_trunc('month', now() at time zone 'UTC') + interval '1 month') at time zone 'UTC' as until),
  s as (select coalesce((select value from public.app_settings where key = 'ai_budget'), '{}'::jsonb) as v),
  c as (select coalesce((v ->> 'limit_usd')::numeric, 190) as lim,
               round(coalesce((v ->> 'limit_usd')::numeric, 190) * (100 - coalesce((v ->> 'keep_pct')::numeric, 5)) / 100, 2) as cap,
               coalesce(v -> 'shares', '{}'::jsonb) as shares from s),
  u as (
    select private.ai_budget_group(source) as g, coalesce(usd, 0) as usd from public.ai_usage_log, m where created_at >= m.since
    union all select 'agents', coalesce(usd, 0) from public.api_agent_runs, m where started_at >= m.since
    union all select 'etc', coalesce(actual_usd, reserved_usd, 0) from public.growth_ai_usage, m where created_at >= m.since),
  g as (select k.key, round(c.cap * coalesce((c.shares ->> k.key)::numeric, 0) / 100, 2) as share, k.n,
               coalesce(round((select sum(u.usd) from u where u.g = k.key), 4), 0) as spent, (select count(*) from u where u.g = k.key) as calls
        from c, (values ('chat', 1), ('reels', 2), ('agents', 3), ('write', 4), ('reply', 5), ('etc', 6)) k(key, n)),
  t as (select coalesce(sum(spent), 0) as spent from g),
  p as (select round(c.cap * (extract(epoch from now() - m.since) / extract(epoch from m.until - m.since))::numeric, 2) as pace from c, m)
  select jsonb_build_object('since', m.since, 'until', m.until, 'limit', c.lim, 'cap', c.cap, 'spent', t.spent, 'pace', p.pace,
    'groups', (select jsonb_agg(jsonb_build_object('key', g.key, 'share', g.share, 'spent', g.spent, 'calls', g.calls,
      'ok', t.spent < c.cap and (g.spent < g.share or t.spent < p.pace)) order by g.n) from g))
  from m, c, t, p
$$;

-- 서버 함수가 답하기 전에 묻는다. why: total(이번 달 한도) · share(그 일의 몫)
create or replace function public.ai_budget_state(p_source text) returns jsonb language sql stable security definer set search_path to '' as $$
  with b as (select private.ai_budget_now() as v),
  g as (select x from b, jsonb_array_elements(b.v -> 'groups') x where x ->> 'key' = private.ai_budget_group(p_source))
  select jsonb_build_object('ok', (g.x ->> 'ok')::boolean, 'spent', b.v -> 'spent', 'cap', b.v -> 'cap', 'group', g.x ->> 'key', 'share', g.x -> 'share', 'group_spent', g.x -> 'spent',
    'why', case when (g.x ->> 'ok')::boolean then '' when (b.v ->> 'spent')::numeric >= (b.v ->> 'cap')::numeric then 'total' else 'share' end,
    'say', case when (g.x ->> 'ok')::boolean then '' when (b.v ->> 'spent')::numeric >= (b.v ->> 'cap')::numeric then '이번 달 AI 한도에 닿았습니다. 매달 1일 오전 9시에 다시 됩니다.'
      else '이번 달 이 일에 쓸 AI 몫을 다 써 잠시 쉽니다. 며칠 지나거나 매달 1일 오전 9시에 다시 됩니다.' end)
  from b, g
$$;

-- 예전 이름: 전체 한도만 본다
create or replace function public.ai_month_state() returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('since', v -> 'since', 'spent', v -> 'spent', 'cap', v -> 'cap', 'ok', (v ->> 'spent')::numeric < (v ->> 'cap')::numeric)
  from (select private.ai_budget_now() as v) b
$$;

-- 정해진 시간에 도는 AI: 멈출 때는 한도 = 쓴 만큼, 아니면 몫(덜 쓴 다른 몫이 있으면 조금씩 더)
create or replace function public.api_agent_budget() returns jsonb language sql stable security definer set search_path to '' as $$
  with b as (select private.ai_budget_now() as v),
  g as (select (x ->> 'spent')::numeric as spent, (x ->> 'share')::numeric as share, (x ->> 'ok')::boolean as ok,
               (b.v ->> 'cap')::numeric - (b.v ->> 'spent')::numeric as room
        from b, jsonb_array_elements(b.v -> 'groups') x where x ->> 'key' = 'agents')
  select jsonb_build_object('month_usd', spent, 'cap_usd', case when ok then least(greatest(share, spent + 1), spent + room) else least(share, spent) end) from g
$$;

-- 전체의 80%를 넘거나 어떤 일이 멈추면 관리자에게 한 달에 한 번씩만 알린다 (금액은 적지 않음)
create or replace function private.ai_budget_notice() returns void language plpgsql security definer set search_path to '' as $$
declare b jsonb := private.ai_budget_now(); v_month text := to_char((b ->> 'since')::timestamptz at time zone 'UTC', 'YYYY-MM'); v_old jsonb; v_sent jsonb; x record; a record;
begin
  -- 두 호출이 한꺼번에 들어와도 한 번만
  perform pg_advisory_xact_lock(hashtext('ai_budget_notice'));
  select value into v_old from public.app_settings where key = 'ai_budget_notice';
  v_sent := case when v_old ->> 'month' = v_month then v_old -> 'sent' else '[]'::jsonb end;
  for x in
    select 'total' as k, '이번 달 AI 사용량이 한도에 닿아 모두 멈췄습니다' as title, 0 as n where (b ->> 'spent')::numeric >= (b ->> 'cap')::numeric
    union all select '80', '이번 달 AI 사용량이 한도의 80%를 넘었습니다', 1 where (b ->> 'spent')::numeric >= (b ->> 'cap')::numeric * 0.8 and (b ->> 'spent')::numeric < (b ->> 'cap')::numeric
    union all select g ->> 'key', '이번 달 몫을 다 써 잠시 멈춘 AI: ' || case g ->> 'key' when 'chat' then '비서 채팅' when 'reels' then '릴스' when 'agents' then '정해진 시간에 도는 AI' when 'write' then '원고' when 'reply' then '댓글 · 섭외' else '그 밖' end, 2
      from jsonb_array_elements(b -> 'groups') g where not (g ->> 'ok')::boolean and (b ->> 'spent')::numeric < (b ->> 'cap')::numeric
    order by n
  loop
    continue when v_sent ? x.k;
    v_sent := v_sent || to_jsonb(x.k);
    for a in select id from public.profiles where role = 'admin' and active and not is_agent loop
      perform public.notify(a.id, '시스템', x.title, 'AI 팀·비용 › Claude Console 에서 하는 일마다 남은 몫을 볼 수 있습니다. 한도는 매달 1일 오전 9시에 새로 시작합니다.', '/agents?tab=console');
    end loop;
  end loop;
  insert into public.app_settings (key, value) values ('ai_budget_notice', jsonb_build_object('month', v_month, 'sent', v_sent))
    on conflict (key) do update set value = excluded.value where public.app_settings.value is distinct from excluded.value;
end $$;

create or replace function public.ai_usage_record(p_source text, p_agent uuid, p_model text, p_input integer, p_output integer, p_cache_read integer, p_cache_write integer, p_web integer)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare r public.ai_model_rates; v_usd numeric;
begin
  select * into r from public.ai_model_rates where model = p_model;
  if not found then select * into r from public.ai_model_rates order by output_usd desc limit 1; end if;
  v_usd := (greatest(coalesce(p_input, 0), 0) * r.input_usd + greatest(coalesce(p_output, 0), 0) * r.output_usd
          + greatest(coalesce(p_cache_read, 0), 0) * r.cache_read_usd + greatest(coalesce(p_cache_write, 0), 0) * r.cache_write_usd) / 1000000.0
          + greatest(coalesce(p_web, 0), 0) * 0.01;
  insert into public.ai_usage_log (source, agent_id, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, web_searches, usd)
  values (left(p_source, 60), p_agent, left(p_model, 80), coalesce(p_input, 0), coalesce(p_output, 0), coalesce(p_cache_read, 0), coalesce(p_cache_write, 0), coalesce(p_web, 0), v_usd);
  -- 알림이 실패해도 사용량 기록은 남긴다
  begin perform private.ai_budget_notice(); exception when others then raise warning 'ai_budget_notice: %', sqlerrm; end;
  return public.ai_month_state();
end $$;

-- 화면(관리자): 보기 · Console 한도 바꾸기
create or replace function public.ai_budget_overview() returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception '관리자만 볼 수 있습니다.' using errcode = '42501'; end if;
  return private.ai_budget_now();
end $$;
create or replace function public.ai_budget_set_limit(p_limit numeric) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception '관리자만 바꿀 수 있습니다.' using errcode = '42501'; end if;
  if p_limit is null or p_limit < 10 or p_limit > 1000 then raise exception '10에서 1,000 사이로 적어 주세요.' using errcode = '22023'; end if;
  update public.app_settings set value = value || jsonb_build_object('limit_usd', round(p_limit, 2)) where key = 'ai_budget';
  return private.ai_budget_now();
end $$;

-- 같은 팝업의 릴스를 다시 만들 때 기사 찾기를 되풀이하지 않는다 (서버만 읽고 씀)
create table if not exists public.reel_research (
  key text primary key check (length(key) between 1 and 200),
  research jsonb not null,
  made_at timestamptz not null default now()
);
alter table public.reel_research enable row level security;
revoke all on public.reel_research from anon, authenticated;
grant select, insert, update, delete on public.reel_research to service_role;

revoke all on function private.ai_budget_group(text), private.ai_budget_now(), private.ai_budget_notice() from public, anon, authenticated;
revoke all on function public.ai_budget_state(text) from public, anon, authenticated;
revoke all on function public.ai_budget_overview(), public.ai_budget_set_limit(numeric) from public, anon;
grant execute on function public.ai_budget_state(text) to service_role;
grant execute on function public.ai_budget_overview(), public.ai_budget_set_limit(numeric) to authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('ai-month-budget', '관리', 'PC', '관리자', '한도가 풀린 뒤 AI 몫이 실제로 세지는지',
   E'1월 1일 오전 9시가 지난 뒤 AI 팀·비용 › Claude Console 을 엽니다.\n비서에게 한 번 물어봅니다.\n화면을 새로 고쳐 ''이번 달 AI 몫''을 봅니다.',
   '비서가 답하고, 비서 채팅의 쓴 돈이 조금 오릅니다. 다른 일은 여유로 보입니다.', '/agents?tab=console', '2026-12-27', 1294)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

-- 예비 AI (2026-12-30 대표 지시 '인트라넷 api 토큰 부족에 대한 대안을 만들어서 적용해').
-- Claude 한 달 한도에 닿으면 사람이 누른 일만 Cloudflare Workers AI 의 하루 무료 몫(10,000 뉴런)으로 잇는다. 넘으면 돈이 아니라 멈춤.
--  · 언제 써도 되는지는 여기 한 곳: 한도에 닿았고(total · share · console) · 사람이 눌렀고 · 허용한 일이고 · 오늘 몫(9,000)이 남았을 때
--  · 사업계획서(plan-writer) · 투자유치 · 정해진 시간에 도는 AI · 릴스 영상은 넣지 않는다 (회사 숫자 · 웹 검색 · 큰 영상)
--  · 부르는 표는 2분 안에 한 번만 (표의 sha256 만 남김) · 물은 글과 답은 저장하지 않는다

create table if not exists private.ai_spare_calls (
  id bigint generated always as identity primary key,
  ticket_hash text not null unique,
  source text not null,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  done_at timestamptz,
  ok boolean,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  neurons numeric not null default 0,
  note text
);
create index if not exists ai_spare_calls_created on private.ai_spare_calls (created_at);
alter table private.ai_spare_calls enable row level security;
revoke all on private.ai_spare_calls from public, anon, authenticated;

insert into public.app_settings (key, value) values ('ai_spare', jsonb_build_object('on', true, 'model', '@cf/google/gemma-4-26b-a4b-it', 'in', 9091, 'out', 27273, 'day', 9000))
on conflict (key) do nothing;

-- 오늘(UTC 하루 = 한국 오전 9시부터) 쓴 몫. 답을 못 적고 끊긴 호출은 한 번에 150 으로 친다
create or replace function private.ai_spare_now() returns jsonb language sql stable security definer set search_path to '' as $$
  with s as (select coalesce((select value from public.app_settings where key = 'ai_spare'), '{}'::jsonb) as v),
  c as (select coalesce(sum(case when done_at is not null then neurons when used_at is not null or created_at > now() - interval '2 minutes' then 150 else 0 end), 0) as used,
               count(*) filter (where ok) as calls
        from private.ai_spare_calls where created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC')
  select jsonb_build_object('on', coalesce((s.v ->> 'on')::boolean, false), 'used', round(c.used), 'day', least(coalesce((s.v ->> 'day')::numeric, 9000), 9500), 'calls', c.calls,
    'ok', coalesce((s.v ->> 'on')::boolean, false) and coalesce(s.v ->> 'model', '') like '@cf/%' and c.used < least(coalesce((s.v ->> 'day')::numeric, 9000), 9500))
  from s, c
$$;

create or replace function private.ai_spare_allows(p_source text) returns boolean language sql immutable set search_path to '' as $$
  select p_source in ('agent-chat', 'trend-cards', 'auto-writer', 'auto-make', 'backlink-writer', 'comment-reply', 'outreach', 'meeting-minutes', 'growth-ai', 'ad-creative-week', 'portfolio-update')
$$;

-- 서버 함수가 부르기 전에 묻는다 (앞의 것에 spare 한 칸만 더함: 지금 무료 AI 로 이을 수 있는지)
create or replace function public.ai_budget_state(p_source text, p_asked boolean default false) returns jsonb language sql stable security definer set search_path to '' as $$
  with b as (select private.ai_budget_now() as v),
  g as (select x from b, jsonb_array_elements(b.v -> 'groups') x where x ->> 'key' = private.ai_budget_group(p_source)),
  w as (select case when g.x ->> 'use' = 'off' then 'off' when g.x ->> 'use' = 'ask' and not coalesce(p_asked, false) then 'ask'
                    when (g.x ->> 'ok')::boolean then '' when b.v ->> 'blocked_until' is not null then 'console'
                    when (b.v ->> 'spent')::numeric >= (b.v ->> 'cap')::numeric then 'total' else 'share' end as why from b, g)
  select jsonb_build_object('ok', (g.x ->> 'ok')::boolean and w.why = '', 'mode', case when w.why in ('off', 'ask') then 'stop' else g.x ->> 'mode' end, 'use', g.x ->> 'use',
    'spent', b.v -> 'spent', 'cap', b.v -> 'cap', 'group', g.x ->> 'key', 'share', g.x -> 'share', 'group_spent', g.x -> 'spent',
    'why', w.why,
    'spare', w.why in ('total', 'share', 'console') and g.x ->> 'mode' = 'stop' and coalesce(p_asked, false) and private.ai_spare_allows(p_source) and (private.ai_spare_now() ->> 'ok')::boolean,
    'say', case w.why when '' then '' when 'off' then 'AI 없이 쓰도록 정해 두었습니다. 관리자가 AI 팀·비용에서 바꿀 수 있습니다.'
      when 'ask' then '필요할 때만 쓰도록 정해 두어 저절로는 쓰지 않습니다.'
      when 'share' then '이번 달 이 일에 쓸 AI 몫을 다 써 잠시 쉽니다. 며칠 지나거나 매달 1일 오전 9시에 다시 됩니다.'
      else '이번 달 AI 한도에 닿았습니다. 매달 1일 오전 9시에 다시 됩니다.' end)
  from b, g, w
$$;

-- 일회용 표 (서버 함수만). 여기서 한도를 다시 확인한다
create or replace function public.ai_spare_open(p_source text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_ticket text;
begin
  perform pg_advisory_xact_lock(hashtext('ai_spare_open'));
  if not coalesce((public.ai_budget_state(p_source, true) ->> 'spare')::boolean, false) then
    return jsonb_build_object('say', case when (private.ai_spare_now() ->> 'on')::boolean then '오늘 무료 AI 몫을 다 썼습니다. 내일 오전 9시에 다시 됩니다.' else '무료 AI를 쓰지 않도록 정해 두었습니다.' end);
  end if;
  v_ticket := encode(extensions.gen_random_bytes(24), 'hex');
  insert into private.ai_spare_calls (ticket_hash, source) values (encode(extensions.digest(v_ticket, 'sha256'), 'hex'), left(p_source, 60));
  delete from private.ai_spare_calls where created_at < now() - interval '90 days';
  return jsonb_build_object('ticket', v_ticket);
end $$;

-- Cloudflare 쪽이 표를 확인한다 (열쇠 없이 열려 있음 — 맞는 표 한 장에 모델 이름만 답함)
create or replace function public.ai_spare_use(p_ticket text) returns text language plpgsql security definer set search_path to '' as $$
declare v_id bigint;
begin
  if p_ticket !~ '^[0-9a-f]{48}$' then return null; end if;
  update private.ai_spare_calls set used_at = now()
   where ticket_hash = encode(extensions.digest(p_ticket, 'sha256'), 'hex') and used_at is null and done_at is null and created_at > now() - interval '2 minutes' returning id into v_id;
  if v_id is null then return null; end if;
  return (select value ->> 'model' from public.app_settings where key = 'ai_spare');
end $$;

-- 쓴 양 적기 (서버 함수만). Cloudflare 가 오늘 몫을 다 썼다고 하면 오늘은 더 부르지 않는다
create or replace function public.ai_spare_done(p_ticket text, p_ok boolean, p_input int, p_output int, p_note text) returns void language plpgsql security definer set search_path to '' as $$
declare s jsonb := (select value from public.app_settings where key = 'ai_spare');
begin
  update private.ai_spare_calls set done_at = now(), ok = p_ok, input_tokens = greatest(coalesce(p_input, 0), 0), output_tokens = greatest(coalesce(p_output, 0), 0), note = nullif(left(p_note, 200), ''),
    neurons = case when p_ok then round((greatest(coalesce(p_input, 0), 0) * coalesce((s ->> 'in')::numeric, 9091) + greatest(coalesce(p_output, 0), 0) * coalesce((s ->> 'out')::numeric, 27273)) / 1000000, 2)
                   when p_note ~* 'allocation|neurons' then 10000 when used_at is not null then 150 else 0 end
   where ticket_hash = encode(extensions.digest(p_ticket, 'sha256'), 'hex') and done_at is null;
end $$;

create or replace function public.ai_budget_overview() returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception '관리자만 볼 수 있습니다.' using errcode = '42501'; end if;
  return private.ai_budget_now() || jsonb_build_object('spare', private.ai_spare_now());
end $$;

create or replace function public.ai_spare_set(p_on boolean) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception '관리자만 바꿀 수 있습니다.' using errcode = '42501'; end if;
  update public.app_settings set value = value || jsonb_build_object('on', coalesce(p_on, false)) where key = 'ai_spare';
  return public.ai_budget_overview();
end $$;

revoke all on function private.ai_spare_now(), private.ai_spare_allows(text) from public, anon, authenticated;
revoke all on function public.ai_budget_state(text, boolean), public.ai_spare_open(text), public.ai_spare_done(text, boolean, int, int, text) from public, anon, authenticated;
grant execute on function public.ai_budget_state(text, boolean), public.ai_spare_open(text), public.ai_spare_done(text, boolean, int, int, text) to service_role;
revoke all on function public.ai_spare_use(text) from public, authenticated;
grant execute on function public.ai_spare_use(text) to anon, service_role;
revoke all on function public.ai_spare_set(boolean) from public, anon;
grant execute on function public.ai_spare_set(boolean) to authenticated;

-- AI 를 쓰는 방법을 일마다 고르기 (2026-12-30 대표 지시 '인트라넷의 ai 사용을 최소한으로 만들어 인트라넷 자체로 운영 되도록 성능을 올려').
--  · off  AI 없이: 어떤 경우에도 부르지 않는다
--  · ask  필요할 때만: 로그인한 사람이 단추를 누르거나 물어본 그 요청에서만 부른다 (예약 · 트리거 · 맥 처리기는 부르지 않는다)
--  · auto 예전처럼: 저절로도 부른다. 값이 없으면 auto 라서 이 파일만 적용하면 달라지는 것이 없다
-- 한도와 몫의 숫자는 건드리지 않는다. 사람이 물어도 몫 · 한도 · Console 멈춤은 그대로 지킨다.
-- 바꾸는 곳은 화면(AI 팀·비용 › Claude Console)의 '쓰는 방법' 하나.

create or replace function private.ai_budget_now() returns jsonb language sql stable security definer set search_path to '' as $$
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
               coalesce(round((select sum(u.usd) from u where u.g = x.key), 4), 0) as spent, (select count(*) from u where u.g = x.key) as calls,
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
$$;

-- 서버 함수가 부르기 전에 묻는다. p_asked 는 로그인한 사람이 지금 누르거나 물은 요청일 때만 true.
-- 같은 이름이 둘이면 p_source 만 적은 부름이 막히므로 예전 것을 지우고 하나만 둔다
drop function if exists public.ai_budget_state(text);
create or replace function public.ai_budget_state(p_source text, p_asked boolean default false) returns jsonb language sql stable security definer set search_path to '' as $$
  with b as (select private.ai_budget_now() as v),
  g as (select x from b, jsonb_array_elements(b.v -> 'groups') x where x ->> 'key' = private.ai_budget_group(p_source)),
  w as (select case when g.x ->> 'use' = 'off' then 'off' when g.x ->> 'use' = 'ask' and not coalesce(p_asked, false) then 'ask'
                    when (g.x ->> 'ok')::boolean then '' when b.v ->> 'blocked_until' is not null then 'console'
                    when (b.v ->> 'spent')::numeric >= (b.v ->> 'cap')::numeric then 'total' else 'share' end as why from b, g)
  select jsonb_build_object('ok', (g.x ->> 'ok')::boolean and w.why = '', 'mode', case when w.why in ('off', 'ask') then 'stop' else g.x ->> 'mode' end, 'use', g.x ->> 'use',
    'spent', b.v -> 'spent', 'cap', b.v -> 'cap', 'group', g.x ->> 'key', 'share', g.x -> 'share', 'group_spent', g.x -> 'spent',
    'why', w.why,
    'say', case w.why when '' then '' when 'off' then 'AI 없이 쓰도록 정해 두었습니다. 관리자가 AI 팀·비용에서 바꿀 수 있습니다.'
      when 'ask' then '필요할 때만 쓰도록 정해 두어 저절로는 쓰지 않습니다.'
      when 'share' then '이번 달 이 일에 쓸 AI 몫을 다 써 잠시 쉽니다. 며칠 지나거나 매달 1일 오전 9시에 다시 됩니다.'
      else '이번 달 AI 한도에 닿았습니다. 매달 1일 오전 9시에 다시 됩니다.' end)
  from b, g, w
$$;

-- 관리자가 화면에서 한 가지씩 바꾼다. 한도 · 몫 · 다른 일의 값은 그대로
create or replace function public.ai_use_set(p_group text, p_use text) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception '관리자만 바꿀 수 있습니다.' using errcode = '42501'; end if;
  if p_group is null or p_group not in ('chat', 'reels', 'agents', 'write', 'reply', 'etc') then raise exception '없는 일입니다.' using errcode = '22023'; end if;
  if p_use is null or p_use not in ('off', 'ask', 'auto') then raise exception '쓰는 방법은 AI 없이, 필요할 때만, 예전처럼 가운데 하나입니다.' using errcode = '22023'; end if;
  update public.app_settings
     set value = value || jsonb_build_object('use', coalesce(value -> 'use', '{}'::jsonb) || jsonb_build_object(p_group, p_use))
   where key = 'ai_budget';
  return private.ai_budget_now();
end $$;

-- 저절로 쓰지 않기로 한 일은 몫을 다 써도 알리지 않는다 (사람이 물을 때 화면이 그 자리에서 말한다)
create or replace function private.ai_budget_notice() returns void language plpgsql security definer set search_path to '' as $$
declare b jsonb := private.ai_budget_now(); v_month text := to_char((b ->> 'since')::timestamptz at time zone 'UTC', 'YYYY-MM'); v_old jsonb; v_sent jsonb; x record; a record;
begin
  perform pg_advisory_xact_lock(hashtext('ai_budget_notice'));
  select value into v_old from public.app_settings where key = 'ai_budget_notice';
  v_sent := case when v_old ->> 'month' = v_month then v_old -> 'sent' else '[]'::jsonb end;
  for x in
    select 'total' as k, '이번 달 AI 사용량이 한도에 닿았습니다' as title, 0 as n where (b ->> 'spent')::numeric >= (b ->> 'cap')::numeric or b ->> 'blocked_until' is not null
    union all select '80', '이번 달 AI 사용량이 한도의 80%를 넘었습니다', 1 where (b ->> 'spent')::numeric >= (b ->> 'cap')::numeric * 0.8 and (b ->> 'spent')::numeric < (b ->> 'cap')::numeric
    union all select 'early', '이 속도면 ' || to_char((b ->> 'runs_out')::timestamptz at time zone 'Asia/Seoul', 'FMMM"월" FMDD"일"') || '쯤 이번 달 AI 한도에 닿습니다', 1
      where (b ->> 'runs_out')::timestamptz < (b ->> 'until')::timestamptz - interval '3 days' and now() > (b ->> 'since')::timestamptz + interval '5 days'
    union all select g ->> 'key', '이번 달 몫을 다 쓴 AI: ' || case g ->> 'key' when 'chat' then '비서 채팅 (가벼운 모델로 계속 답함)' when 'reels' then '릴스' when 'agents' then '정해진 시간에 도는 AI' when 'write' then '원고' when 'reply' then '댓글 · 섭외' else '그 밖' end, 2
      from jsonb_array_elements(b -> 'groups') g where g ->> 'use' = 'auto' and not (g ->> 'ok')::boolean and (b ->> 'spent')::numeric < (b ->> 'cap')::numeric and b ->> 'blocked_until' is null
    order by n
  loop
    continue when v_sent ? x.k or (x.k in ('80', 'early') and v_sent ? 'total'); -- 이미 닿았다고 알렸으면 '곧 닿는다'는 보내지 않는다
    v_sent := v_sent || to_jsonb(x.k);
    for a in select id from public.profiles where role = 'admin' and active and not is_agent loop
      perform public.notify(a.id, '시스템', x.title, 'AI 팀·비용 › Claude Console 에서 하는 일마다 남은 몫과 다 썼을 때의 방법을 볼 수 있습니다. 한도는 매달 1일 오전 9시에 새로 시작합니다.', '/agents?tab=console');
    end loop;
  end loop;
  insert into public.app_settings (key, value) values ('ai_budget_notice', jsonb_build_object('month', v_month, 'sent', v_sent))
    on conflict (key) do update set value = excluded.value where public.app_settings.value is distinct from excluded.value;
end $$;

revoke all on function private.ai_budget_now(), private.ai_budget_notice() from public, anon, authenticated;
revoke all on function public.ai_budget_state(text, boolean) from public, anon, authenticated;
grant execute on function public.ai_budget_state(text, boolean) to service_role;
revoke all on function public.ai_use_set(text, text) from public, anon;
grant execute on function public.ai_use_set(text, text) to authenticated, service_role;

-- 비서에게 정해진 시간마다 시키던 일 끄기 (지우지 않음). 같은 일은 다음 파일(20261230210000)의 규칙이 AI 없이 한다.
-- 되돌리기: update public.agent_schedules s set enabled = (b.value -> 'schedules' ->> s.id::text)::boolean from public.app_settings b where b.key = 'ai_schedules_before' and b.value -> 'schedules' ? s.id::text;
do $$
declare v_ids uuid[] := array[
    'ccb23725-9f4b-47dc-8c28-3cc424c639eb', '9d146e80-105f-454b-8d74-470d5ec32119', -- 메일 확인 09시 ~ 18시 (한 시간마다)
    '3231c05c-5679-44e4-bd29-3a6a4a1aa632', '0ec904e0-62e7-4dfc-8a3d-3e21076d6de5',
    '0e182521-329a-4ac1-ac53-e7d5f60ef8bb', '04bc48b4-a3b2-4197-9c5c-d8fdc737aea7',
    'f985d3d1-f213-44a5-a13c-cccac33642cd', '632636d4-cfe4-4b78-926c-da0a4fc677fc',
    '09c82198-b9d3-488f-855c-5dc5abbb29b6', 'a36c961e-fe2c-4776-b15a-74df5e8e5414',
    'ebf1cfa5-0d5d-4fdf-957e-3717c574792f', -- 아침 브리핑
    '643d1bdc-8b85-4fad-a04c-6b16e17a9df9', -- 저녁 마감 점검
    '78bf0362-3d07-44de-88f4-7bb35f7df2ee', -- 금요일 주간 보고 초안
    '11e267aa-cbd7-4112-b99e-38b49ebe0a03', -- 결재 챙기기 오전
    '1c25ef7b-6ae1-463e-b82f-564cafc504e2', -- 결재 챙기기 오후
    'eac27e7e-87fe-4d15-b352-324798906930' -- 정부지원사업 주간 점검
  ]::uuid[]; v_was jsonb;
begin
  -- 껐던 것을 사람이 다시 켠 뒤 이 파일이 또 돌아도 다시 끄지 않는다
  if exists (select 1 from public.app_settings where key = 'ai_schedules_before' and value ? 'schedules') then return; end if;
  select jsonb_object_agg(id, enabled) into v_was from public.agent_schedules where id = any (v_ids);
  if v_was is null then return; end if;
  insert into public.app_settings (key, value) values ('ai_schedules_before', jsonb_build_object('schedules', v_was))
    on conflict (key) do update set value = public.app_settings.value || excluded.value;
  update public.agent_schedules set enabled = false where id = any (v_ids) and enabled;
end $$;

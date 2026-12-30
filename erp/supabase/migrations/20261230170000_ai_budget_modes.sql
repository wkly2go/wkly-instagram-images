-- AI 한 달 사용량을 끝까지 쓰는 방법 (2026-12-30 대표 지시 '클로드 콘솔의 사용량을 분석해서 한달 사용량을 효과적으로 만들 방안 마련하고 콘솔 토큰을 다사용하면 대안을 제안해').
-- 한도 숫자는 그대로 두고, 멈추기 전에 덜 드는 방법으로 낮춘다.
--  · 절약: 그 일이 자기 몫의 70%를 넘었고 날짜보다 빨리 쓰면 한 단계 가벼운 모델로 (서버 함수가 mode 를 보고 고름)
--  · 가벼운 답: 비서 채팅은 몫이나 이번 달 한도에 닿아도 남겨 둔 5% 안에서 가장 가벼운 모델로 계속 답한다 (한도의 99%에서 멈춤)
--  · 콘텐츠 먼저: 릴스 · 원고 · 댓글이 아직 안 쓴 몫은 다른 일이 앞당겨 쓰지 못한다
--  · Console 이 먼저 멈추면(우리가 센 돈과 조금 다를 수 있음) 여섯 시간씩 모두 쉰다 — 한도를 다시 적으면 바로 풀린다
--  · 이 속도로 가면 언제 다 쓰는지 미리 보여 주고, 사흘 넘게 일찍 끝날 것 같으면 한 달에 한 번 알린다

-- 가격표: Sonnet 의 캐시 읽기는 100만 토큰에 0.1달러 (0.2 로 적혀 있어 실제보다 많이 세고 있었음)
update public.ai_model_rates set cache_read_usd = 0.1, note = '2026-12-30 가격표 확인 · 캐시 읽기 0.1' where model = 'claude-sonnet-5-5' and cache_read_usd <> 0.1;
insert into public.ai_model_rates (model, input_usd, output_usd, cache_read_usd, cache_write_usd, note) values ('claude-sonnet-5-6', 2, 10, 0.1, 2.5, '2026-12-30 가격표') on conflict (model) do nothing;

create or replace function private.ai_budget_now() returns jsonb language sql stable security definer set search_path to '' as $$
  with m as (select date_trunc('month', now() at time zone 'UTC') at time zone 'UTC' as since,
                    (date_trunc('month', now() at time zone 'UTC') + interval '1 month') at time zone 'UTC' as until),
  s as (select coalesce((select value from public.app_settings where key = 'ai_budget'), '{}'::jsonb) as v),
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
      'mode', case when o.ok and o.spent >= o.share * 0.7 and o.spent > o.share * p.part then 'saver' when o.ok then 'normal'
                   when o.key = 'chat' and k.until is null and t.spent < c.hard then 'light' else 'stop' end) order by o.n) from o))
  from m, c, t, p, r, k
$$;

-- 서버 함수가 부르기 전에 묻는다. ok 는 예전 뜻 그대로, mode 는 normal · saver · light(비서 채팅만) · stop
create or replace function public.ai_budget_state(p_source text) returns jsonb language sql stable security definer set search_path to '' as $$
  with b as (select private.ai_budget_now() as v),
  g as (select x from b, jsonb_array_elements(b.v -> 'groups') x where x ->> 'key' = private.ai_budget_group(p_source)),
  w as (select case when (g.x ->> 'ok')::boolean then '' when b.v ->> 'blocked_until' is not null then 'console'
                    when (b.v ->> 'spent')::numeric >= (b.v ->> 'cap')::numeric then 'total' else 'share' end as why from b, g)
  select jsonb_build_object('ok', (g.x ->> 'ok')::boolean, 'mode', g.x ->> 'mode', 'spent', b.v -> 'spent', 'cap', b.v -> 'cap', 'group', g.x ->> 'key', 'share', g.x -> 'share', 'group_spent', g.x -> 'spent',
    'why', w.why,
    'say', case w.why when '' then '' when 'share' then '이번 달 이 일에 쓸 AI 몫을 다 써 잠시 쉽니다. 며칠 지나거나 매달 1일 오전 9시에 다시 됩니다.'
      else '이번 달 AI 한도에 닿았습니다. 매달 1일 오전 9시에 다시 됩니다.' end)
  from b, g, w
$$;

-- Console 이 한도로 거절하면 서버 함수가 알려 준다. 관리자가 Console 에서 한도를 올릴 수 있으니 여섯 시간까지만 쉰다
create or replace function public.ai_console_blocked() returns void language plpgsql security definer set search_path to '' as $$
begin
  insert into public.app_settings (key, value)
  values ('ai_console_block', jsonb_build_object('until', least(now() + interval '6 hours', (date_trunc('month', now() at time zone 'UTC') + interval '1 month') at time zone 'UTC')))
  on conflict (key) do update set value = excluded.value;
  -- 알림이 실패해도 멈춤은 남긴다
  begin perform private.ai_budget_notice(); exception when others then raise warning 'ai_budget_notice: %', sqlerrm; end;
end $$;

create or replace function public.ai_budget_set_limit(p_limit numeric) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_old numeric := (private.ai_budget_now() ->> 'limit')::numeric;
begin
  if not public.is_admin() then raise exception '관리자만 바꿀 수 있습니다.' using errcode = '42501'; end if;
  if p_limit is null or p_limit < 10 or p_limit > 1000 then raise exception '10에서 1,000 사이로 적어 주세요.' using errcode = '22023'; end if;
  update public.app_settings set value = value || jsonb_build_object('limit_usd', round(p_limit, 2)) where key = 'ai_budget';
  -- 한도를 올리면 새 한도에 맞춰 알림도 다시 한 번씩
  delete from public.app_settings where key = 'ai_console_block' or (key = 'ai_budget_notice' and p_limit > v_old);
  return private.ai_budget_now();
end $$;

-- 알림: 80% · 모두 멈춤 · 몫을 다 씀에 더해, 사흘 넘게 일찍 끝날 것 같으면 미리 한 번 (금액은 적지 않음)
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
      from jsonb_array_elements(b -> 'groups') g where not (g ->> 'ok')::boolean and (b ->> 'spent')::numeric < (b ->> 'cap')::numeric and b ->> 'blocked_until' is null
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
revoke all on function public.ai_budget_state(text), public.ai_console_blocked() from public, anon, authenticated;
grant execute on function public.ai_budget_state(text), public.ai_console_blocked() to service_role;
revoke all on function public.ai_budget_set_limit(numeric) from public, anon;
grant execute on function public.ai_budget_set_limit(numeric) to authenticated;

-- 정해진 시간에 도는 AI: 하루 한 번은 그대로 두고, 바뀐 것이 거의 없던 회차와 검색 수를 줄인다
--  · SNS 인기 영상: 하루 두 번 → 월 · 수 · 금 한 번 (12월 23번 가운데 20번이 새로 찾은 것 없음)
--  · 검색 노출: 매일 그대로, 스무 질문을 홀수 · 짝수로 나눠 하루 열 개씩
--  · 거래처 리포트: 주말은 쉼
update public.api_agents set times = array['08:27'], weekdays = array[1, 3, 5], web_max = 8 where code = 'SNS' and times = array['08:27', '17:27'];
update public.api_agents set weekdays = array[1, 2, 3, 4, 5] where code = 'CLIENT' and weekdays is null;
update public.api_agents set web_max = 11, instructions = replace(instructions, 'Measure ALL question items Q01–Q20 every day with web search',
  'Measure HALF of the question items each day with web search: odd numbers (Q01, Q03 …) on odd calendar dates in Korea, even numbers (Q02, Q04 …) on even dates; for the other half keep the last value and do not save it again. Use web search')
  where code = 'SEO' and web_max = 20 and position('Measure ALL question items Q01–Q20 every day with web search' in instructions) > 0;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('ai-saver-mode', '관리', 'PC', '관리자', '절약 모드에서도 비서가 제대로 답하는지',
   E'AI 팀·비용 › Claude Console 에서 비서 채팅이 ''절약''이나 ''가벼운 답''으로 바뀐 날을 봅니다.\n비서에게 오늘 할 일과 프로젝트 하나를 물어봅니다.\n답이 맞는지 화면과 견줍니다.',
   '비서가 멈추지 않고 답합니다. 가벼운 답일 때는 끝에 안내 한 줄이 붙습니다.', '/agents?tab=console', '2026-12-30', 1295)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

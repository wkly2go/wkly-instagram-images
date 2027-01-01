-- 지급 크레딧 확인 화면 (2027-01-02 대표 '확인 화면 만들기')
--  - 사람이 각 회사 결제 화면에서 본 잔액과 '자동 충전 꺼짐'을 적으면 24시간 동안 협업이 열린다. 적은 기록은 지우지 않는다
--  - 제작실의 Claude 에도 같은 24시간 확인을 붙인다. 적용하면 첫 확인을 적을 때까지 Claude 쪽은 멈춘다
--  - 한도(limit_usd)와 시범 기간(ends_at)은 이 화면으로 바뀌지 않는다. 일부러 멈출 때는 wkly_editor_policy.enabled 를 끈다(확인을 적어도 켜지지 않는다)
--  - 실제 잔액은 이 파일에 적지 않는다
create table if not exists private.wkly_grant_checks (
  id bigint generated always as identity primary key,
  provider text not null check (provider in ('chatgpt', 'claude')),
  balance_usd numeric not null check (balance_usd >= 0 and balance_usd < 1000000),
  billing_off boolean not null check (billing_off),
  new_grant boolean not null default false,
  settled int not null default 0,
  checked_by uuid not null,
  checked_at timestamptz not null default now(),
  valid_until timestamptz not null,
  check (valid_until > checked_at and valid_until <= checked_at + interval '24 hours')
);
create index if not exists wkly_grant_checks_last on private.wkly_grant_checks(provider, checked_at desc);
alter table private.wkly_grant_checks enable row level security;
revoke all on private.wkly_grant_checks from public, anon, authenticated, service_role;
-- 잔액을 다시 읽으면 confirmed_at 이 바뀐다. 시범 누적은 처음 시작한 때부터 센다
alter table private.wkly_editor_policy add column if not exists pilot_from timestamptz;

/** 그 시각 뒤에 인트라넷이 쓴 것으로 적은 금액 */
create or replace function private.wkly_grant_used(p_provider text, p_from timestamptz) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when p_provider = 'chatgpt' then coalesce((select sum(usd) from public.ai_usage_log where created_at >= p_from and model like 'gpt-%'), 0)
    else coalesce((select sum(usd) from public.ai_usage_log where created_at >= p_from and model like 'claude%'), 0)
       + coalesce((select sum(usd) from public.api_agent_runs where coalesce(finished_at, started_at) >= p_from), 0) -- 적기 전에 시작해 뒤에 끝난 것도 센다
       + coalesce((select sum(coalesce(actual_usd, reserved_usd)) from public.growth_ai_usage where created_at >= p_from), 0) end
$$;
revoke all on function private.wkly_grant_used(text, timestamptz) from public, anon, authenticated, service_role;

create or replace function private.wkly_other_block() returns text
language plpgsql security definer set search_path = '' as $$
declare p private.wkly_editor_policy; c private.wkly_grant_checks; used numeric; ts timestamptz := clock_timestamp();
begin
  select * into c from private.wkly_grant_checks where provider = 'claude' order by checked_at desc, id desc limit 1;
  if not found or (c.billing_off and c.checked_at <= ts and c.valid_until > ts + interval '2 minutes') is not true then
    return '무료 지급 잔액과 결제 차단 상태를 다시 확인해야 합니다.'; end if;
  select * into p from private.wkly_editor_policy where provider = 'claude';
  if not found or (p.enabled and p.model = 'claude-haiku-5-5' and p.confirmed_at <= ts and p.ends_at > ts + interval '2 minutes'
      and p.expires_at > ts + interval '1 day' and p.limit_usd > 0) is not true
      or not exists (select 1 from public.app_settings s, lateral jsonb_array_elements(s.value -> 'grants') g where s.key = 'anthropic_free_credit'
        and s.value -> 'paid_allowed' = 'false'::jsonb and (g ->> 'left_usd')::numeric > 0 and (g ->> 'expires_at')::timestamptz > ts) then
    return 'Claude 사용 기간이나 지급 한도를 확인해 주세요.'; end if;
  if exists (select 1 from private.wkly_editor_jobs where provider = 'claude' and state in ('held', 'unknown')) then
    return 'Claude 요청이 처리 중이거나 사용량 확인이 필요합니다.'; end if;
  used := private.wkly_grant_used('claude', p.confirmed_at);
  if (used >= 0 and p.available_usd - used > p.limit_usd and (p.console_reading ->> 'balance_usd')::numeric >= p.available_usd) is not true then
    return 'Claude의 남은 무료 잔액이 부족합니다.'; end if;
  return null;
end $$;
revoke all on function private.wkly_other_block() from public, anon, authenticated, service_role;

-- 사람이 본 값을 적는다. 이 함수를 예약 · 트리거 · 서버가 부르는 길을 만들지 않는다
create or replace function public.wkly_grant_confirm(p_provider text, p_balance numeric, p_billing_off boolean, p_new_grant boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare bal numeric := round(p_balance, 2); last_bal numeric; spent numeric; ts timestamptz; n int; p private.wkly_editor_policy;
begin
  if public.is_admin() is not true or not exists (select 1 from public.profiles where id = auth.uid() and active and not is_agent) then
    raise exception '관리자만 적을 수 있습니다.' using errcode = '42501'; end if;
  if (p_provider in ('chatgpt', 'claude')) is not true then raise exception '어느 회사인지 알 수 없습니다.' using errcode = '22023'; end if;
  if (bal >= 0 and bal < 1000000) is not true then raise exception '결제 화면에 보이는 남은 금액을 적어 주세요.' using errcode = '22023'; end if;
  if p_billing_off is not true then raise exception '자동 충전이 꺼져 있을 때만 쓸 수 있습니다.' using errcode = '22023'; end if;
  -- 예약과 같은 자물쇠: 적는 동안 새 요청이 끼어들지 않는다
  perform pg_advisory_xact_lock(hashtext('wkly_grant_hold'));
  ts := clock_timestamp();
  select * into p from private.wkly_editor_policy where provider = p_provider for update;
  if not found or (p_provider = 'chatgpt' and not exists (select 1 from private.wkly_gpt_approval where singleton)) then
    raise exception '지급 계정이 아직 등록되지 않았습니다.' using errcode = '22023'; end if;
  select balance_usd into last_bal from private.wkly_grant_checks where provider = p_provider order by checked_at desc, id desc limit 1;
  if last_bal is null then last_bal := case when p_provider = 'chatgpt' then (select promotional_usd from private.wkly_gpt_approval where singleton) else p.available_usd end; end if;
  -- 쓴 만큼 줄어 있어야 한다. 결제한 돈이 섞이면 여기서 드러난다(공급사 집계가 늦는 만큼은 봐준다)
  spent := private.wkly_grant_used(p_provider, p.confirmed_at);
  if (bal > last_bal or bal > last_bal - spent + greatest(1, spent * 0.1)) and p_new_grant is not true then
    raise exception '기록보다 많이 남아 있습니다. 직접 결제한 돈이 없는지 확인해 주세요.' using errcode = '22023'; end if;
  -- 결과를 모르는 요청은 가장 많이 나왔을 값으로 센다. 지금 적는 잔액에는 이미 빠져 있다
  with s as (
    update private.wkly_editor_jobs set state = 'done', actual_usd = max_usd, completed_at = ts
    where provider = p_provider and (state = 'unknown' or (state = 'held' and created_at < ts - interval '10 minutes'))
    returning source, model, max_usd, created_at
  ), l as (
    insert into public.ai_usage_log(created_at, source, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, web_searches, usd)
    select created_at, source, model, 0, 0, 0, 0, 0, max_usd from s returning 1
  ) select count(*) into n from l;
  update private.wkly_editor_policy set available_usd = bal, pilot_from = coalesce(pilot_from, confirmed_at), confirmed_at = ts,
    console_reading = case when p_provider = 'claude' then (coalesce(console_reading, '{}') #- '{console,org_month_used_usd}')
      || jsonb_build_object('balance_usd', bal, 'balance_as_of', to_char(ts at time zone 'Asia/Seoul', 'YYYY-MM-DD')) else console_reading end
    where provider = p_provider;
  if p_provider = 'chatgpt' then
    -- 잔액이 0이면 금액은 그대로 두고 끈다
    update private.wkly_gpt_approval set promotional_usd = case when bal > 0 then bal else promotional_usd end,
      -- 낮춰 둔 한도를 다시 적는 것만으로 올리지 않는다
      hard_limit_usd = case when bal <= 0 then hard_limit_usd when p_new_grant then bal / 2 else least(hard_limit_usd, bal / 2) end,
      checked_at = ts, valid_until = ts + interval '24 hours', billing_off = true, enabled = bal > 0 where singleton;
  end if;
  insert into private.wkly_grant_checks(provider, balance_usd, billing_off, new_grant, settled, checked_by, checked_at, valid_until)
    values (p_provider, bal, true, coalesce(p_new_grant, false), n, auth.uid(), ts, ts + interval '24 hours');
  return public.wkly_grant_status();
end $$;
revoke all on function public.wkly_grant_confirm(text, numeric, boolean, boolean) from public, anon, service_role;
grant execute on function public.wkly_grant_confirm(text, numeric, boolean, boolean) to authenticated;

create or replace function public.wkly_editor_totals() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if public.is_admin() is not true then raise exception '관리자 전용' using errcode = '42501'; end if;
  return (select jsonb_build_object('limit', min(c.limit_usd), 'until', min(c.ends_at),
    'reserved', (select coalesce(sum(max_usd), 0) from private.wkly_editor_jobs where state in ('unknown', 'held')),
    'rows', jsonb_agg(jsonb_build_object('provider', c.provider, 'model', c.model, 'ready', c.enabled and least(c.ends_at, c.expires_at) > now(),
      'calls', a.calls, 'usd', a.usd, 'input', a.it, 'cached', a.ct, 'output', a.ot) order by c.provider))
    from private.wkly_editor_policy c cross join lateral (
      select count(*) calls, coalesce(sum(usd), 0) usd, coalesce(sum(input_tokens + cache_read_tokens + cache_write_tokens), 0) it,
        coalesce(sum(cache_read_tokens), 0) ct, coalesce(sum(output_tokens), 0) ot from public.ai_usage_log
      where model = c.model and source like 'wkly-%' and created_at >= coalesce(c.pilot_from, c.confirmed_at)) a);
end $$;
revoke all on function public.wkly_editor_totals() from public, anon;
grant execute on function public.wkly_editor_totals() to authenticated;

create or replace function public.wkly_grant_status() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a private.wkly_gpt_approval; checks jsonb; total jsonb; spent numeric; month jsonb; gpt text; other text;
begin
  if public.is_admin() is not true then raise exception '관리자 전용' using errcode = '42501'; end if;
  select * into a from private.wkly_gpt_approval where singleton;
  select jsonb_object_agg(p.provider, jsonb_build_object('at', x.at, 'until', x.until, 'by', x.by, 'balance', x.balance,
      'used', round(private.wkly_grant_used(p.provider, x.at), 4),
      'open', (select count(*) from private.wkly_editor_jobs j where j.provider = p.provider and (j.state = 'unknown' or (j.state = 'held' and j.created_at < now() - interval '10 minutes')))))
    into checks
    from private.wkly_editor_policy p
    left join lateral (select c.checked_at, c.valid_until, c.balance_usd, f.name from private.wkly_grant_checks c left join public.profiles f on f.id = c.checked_by
      where c.provider = p.provider order by c.checked_at desc, c.id desc limit 1) c on true
    cross join lateral (select coalesce(c.checked_at, case when p.provider = 'chatgpt' then a.checked_at else p.confirmed_at end) as at,
      case when p.provider = 'chatgpt' then a.valid_until else c.valid_until end as until, c.name as by,
      coalesce(c.balance_usd, case when p.provider = 'chatgpt' then a.promotional_usd else p.available_usd end) as balance) x;
  -- 두 AI 를 더한 한도와 이달 한도는 부를 때(wkly_editor_hold) 보므로, 화면에도 같은 까닭을 보인다
  total := public.wkly_editor_totals();
  month := public.ai_budget_state('wkly-draft', true);
  select coalesce(sum(coalesce(actual_usd, max_usd)), 0) into spent from private.wkly_editor_jobs where state <> 'rejected';
  gpt := coalesce(private.wkly_gpt_block(false), case when spent + 0.05 > (total ->> 'limit')::numeric then '공동 사용 한도에 도달해 중단했습니다.' when (month ->> 'ok')::boolean is not true then month ->> 'say' end);
  other := coalesce(private.wkly_other_block(), case when spent + 0.01 > (total ->> 'limit')::numeric then '공동 사용 한도에 도달해 중단했습니다.' when (month ->> 'ok')::boolean is not true then month ->> 'say' end);
  return total || jsonb_build_object('checkedUntil', a.valid_until, 'gptStop', gpt, 'otherStop', other,
    'checks', coalesce(checks, '{}'), 'org', right(a.org_ref, 4));
end $$;
revoke all on function public.wkly_grant_status() from public, anon;
grant execute on function public.wkly_grant_status() to authenticated;

update public.usage_checks set title = 'AI 협업: 크레딧 확인을 적으면 24시간 열리고, 지나면 멈추는지',
  steps = E'콘텐츠 제작실의 ''AI 협업''을 열고 아래 ''크레딧 확인''을 봅니다.\nChatGPT와 Claude에서 ''확인하기''를 누르고 결제 화면을 엽니다.\n남은 크레딧을 적고 자동 충전 칸을 누른 뒤 ''확인 저장''을 누릅니다.\n''가상 예제 불러오기''로 초안을 하나 만들어 봅니다.',
  expect = '언제까지 열려 있는지 보이고 초안이 나옵니다. 그 시각이 지나면 다시 멈춥니다.', path = '/review?s=pair'
where key = 'ai-team-keys';

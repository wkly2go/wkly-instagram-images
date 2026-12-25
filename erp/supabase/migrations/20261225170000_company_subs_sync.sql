-- 프로그램 구독 자동 갱신 (2026-12-25 대표 '프로그램 구독을 항상 업데이트하고')
--  매일 08:40 함수 subs-sync 가 회사 메일의 결제 · 갱신 · 해지 메일을 읽어 company_sub_events_put 에 넘기고, 이 함수만 구독 표를 고친다.
--  메일에 적힌 것만 넣는다: 못 읽은 금액은 비워 두고 '확인할 것'(check_note)으로, 계산한 다음 결제일은 renew_source '계산'으로 구분한다.
--  사람이 고친 뒤(manual_at)에 온 메일만 그 값을 바꾼다. 카드 번호 · 메일 본문은 저장하지 않는다.
alter table public.company_subscriptions
  add column if not exists sync_key text,
  add column if not exists last_paid_on date,
  add column if not exists last_paid_amount numeric(14, 2),
  add column if not exists last_paid_currency text check (last_paid_currency in ('KRW', 'USD')),
  add column if not exists renew_source text not null default '직접' check (renew_source in ('직접', '메일', '계산')),
  add column if not exists ends_on date,
  add column if not exists check_note text not null default '',
  add column if not exists manual_at timestamptz,
  add column if not exists merged_into uuid references public.company_subscriptions(id) on delete set null;
create unique index if not exists company_subscriptions_sync_key on public.company_subscriptions (sync_key) where sync_key is not null;
create index if not exists company_subscriptions_merged_into on public.company_subscriptions (merged_into) where merged_into is not null;

create table if not exists public.company_sub_events (
  id uuid primary key default gen_random_uuid(),
  dedupe text not null unique,
  mail_id text not null,
  sub_id uuid references public.company_subscriptions(id) on delete set null,
  sync_key text not null,
  service text not null,
  sender text not null default '',
  kind text not null check (kind in ('결제', '새 구독', '갱신 예정', '해지 예정', '해지', '실패', '영수증')),
  happened_on date not null,
  plan text,
  cycle text check (cycle in ('월', '연')),
  amount numeric(14, 2),
  currency text check (currency in ('KRW', 'USD')),
  next_on date,
  prev_amount numeric(14, 2),
  state text not null default '기록' check (state in ('반영', '기록', '확인 필요', '구독 아님')),
  created_at timestamptz not null default now()
);
create index if not exists company_sub_events_sub on public.company_sub_events (sub_id, happened_on desc);
create index if not exists company_sub_events_key on public.company_sub_events (sync_key, state);
alter table public.company_sub_events enable row level security;
drop policy if exists company_sub_events_admin on public.company_sub_events;
create policy company_sub_events_admin on public.company_sub_events for select to authenticated using ((select public.is_admin()));
revoke all on public.company_sub_events from public, anon, authenticated;
grant select on public.company_sub_events to authenticated;
grant all on public.company_sub_events to service_role;

-- 사람(화면 · 비서)이 고치면 표시해 두고 '확인할 것'을 지운다. 자동 갱신은 app.subs_sync 를 켜고 고친다
create or replace function private.company_subscription_manual() returns trigger
language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('app.subs_sync', true), '') = '1' then return new; end if;
  new.manual_at := now();
  new.check_note := '';
  if tg_op = 'UPDATE' and new.renew_on is distinct from old.renew_on then new.renew_source := '직접'; end if;
  if tg_op = 'UPDATE' and new.active and not old.active then new.ends_on := null; end if;
  return new;
end $$;
drop trigger if exists company_subscription_manual on public.company_subscriptions;
create trigger company_subscription_manual before insert or update on public.company_subscriptions
  for each row execute function private.company_subscription_manual();

-- 메일에서 읽은 일 한 건을 구독 한 줄에 반영
create or replace function private.company_sub_event_apply(p_event uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.company_sub_events; s public.company_subscriptions; v_mail_wins boolean; v_next date; v_step interval;
begin
  select * into e from public.company_sub_events where id = p_event;
  select * into s from public.company_subscriptions where id = e.sub_id for update;
  if s.id is null then return; end if;
  perform set_config('app.subs_sync', '1', true);
  -- 사람이 고친 날보다 뒤에 일어난 일이거나 아직 비어 있는 칸일 때만 값을 바꾼다
  v_mail_wins := s.manual_at is null or e.happened_on > (s.manual_at at time zone 'Asia/Seoul')::date;

  if e.kind in ('결제', '새 구독') then
    if s.last_paid_on is null or e.happened_on >= s.last_paid_on then
      s.last_paid_on := e.happened_on;
      s.last_paid_amount := e.amount;
      s.last_paid_currency := e.currency;
      if e.kind = '새 구독' and v_mail_wins then s.name := e.service; s.plan := coalesce(e.plan, s.plan); s.cycle := coalesce(e.cycle, s.cycle);
      elsif s.plan = '' and e.plan is not null then s.plan := e.plan; end if;
      -- 연 구독에 온 월 정산 영수증처럼 주기가 다르면 기록만 한다
      if e.amount is not null and s.cycle in ('월', '연') and coalesce(e.cycle, s.cycle) = s.cycle and (v_mail_wins or s.amount = 0) then
        update public.company_sub_events set prev_amount = nullif(s.amount, 0) where id = e.id and (s.amount <> e.amount or s.currency <> e.currency);
        s.amount := e.amount; s.currency := e.currency;
      end if;
      if s.cycle in ('월', '연') and coalesce(e.cycle, s.cycle) = s.cycle then
        v_step := case s.cycle when '월' then interval '1 month' else interval '1 year' end;
        v_next := coalesce(e.next_on, (e.happened_on + v_step)::date);
        -- 이미 적힌 날짜가 비슷하면(월 10일 · 연 30일 안) 그대로 둔다
        if s.renew_on is null or e.next_on is not null or (v_mail_wins and abs(s.renew_on - v_next) > case s.cycle when '월' then 10 else 30 end) then
          s.renew_on := v_next; s.renew_source := case when e.next_on is null then '계산' else '메일' end;
        end if;
      end if;
      s.check_note := case when not s.active then '해지로 두었던 구독에서 결제가 있었습니다'
                           when e.amount is null and s.amount = 0 then to_char(e.happened_on, 'MM.DD') || ' 결제 메일에서 금액을 읽지 못했습니다' else '' end;
      s.active := true; s.ends_on := null;
    end if;
  elsif e.kind = '영수증' then
    if s.last_paid_on is null or e.happened_on >= s.last_paid_on then
      s.last_paid_on := e.happened_on; s.last_paid_amount := null; s.last_paid_currency := null;
      if s.amount = 0 then s.check_note := to_char(e.happened_on, 'MM.DD') || ' 영수증 도착 · 금액과 요금제를 확인해 주세요'; end if;
    end if;
  elsif e.kind = '갱신 예정' then
    if s.active and e.next_on is not null and (v_mail_wins or s.renew_on is null) and (s.renew_on is null or e.next_on >= s.renew_on) then
      s.renew_on := e.next_on; s.renew_source := '메일';
      if e.amount is not null and v_mail_wins then s.amount := e.amount; s.currency := e.currency; end if;
    end if;
  elsif e.kind = '해지 예정' then
    if e.next_on is not null and v_mail_wins and coalesce(s.last_paid_on, '-infinity') <= e.next_on then
      s.ends_on := e.next_on; s.active := e.next_on >= (now() at time zone 'Asia/Seoul')::date; s.renew_on := null;
    end if;
  elsif e.kind = '해지' then
    if v_mail_wins and coalesce(s.last_paid_on, '-infinity') <= e.happened_on then s.active := false; s.ends_on := e.happened_on; s.renew_on := null; s.check_note := ''; end if;
  elsif e.kind = '실패' then
    if s.last_paid_on is null or e.happened_on >= s.last_paid_on then s.check_note := to_char(e.happened_on, 'MM.DD') || ' 결제 실패 메일이 왔습니다'; end if;
  end if;

  update public.company_subscriptions set name = s.name, plan = s.plan, cycle = s.cycle, amount = s.amount, currency = s.currency, renew_on = s.renew_on, renew_source = s.renew_source,
    last_paid_on = s.last_paid_on, last_paid_amount = s.last_paid_amount, last_paid_currency = s.last_paid_currency, active = s.active, ends_on = s.ends_on, check_note = s.check_note, updated_at = now()
   where id = s.id;
  update public.company_sub_events set state = '반영' where id = e.id;
  perform set_config('app.subs_sync', '', true);
end $$;

-- 함수 subs-sync 만 부름. 같은 메일을 다시 보내도 한 번만 들어간다
create or replace function public.company_sub_events_put(p_events jsonb, p_quiet boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x jsonb; v_id uuid; v_sub uuid; v_state text; n_new int := 0; n_ask int := 0; n_bad int := 0; v_lines text := '';
begin
  perform pg_advisory_xact_lock(hashtext('company_sub_events_put'));
  for x in select value from jsonb_array_elements(p_events) with ordinality t(value, i) order by value ->> 'happened_on', i loop
    v_id := null; v_sub := null;
    insert into public.company_sub_events (dedupe, mail_id, sync_key, service, sender, kind, happened_on, plan, cycle, amount, currency, next_on)
    values (x ->> 'dedupe', x ->> 'mail_id', x ->> 'key', left(x ->> 'service', 80), left(coalesce(x ->> 'sender', ''), 120), x ->> 'kind', (x ->> 'happened_on')::date,
      left(x ->> 'plan', 80), x ->> 'cycle', (x ->> 'amount')::numeric, x ->> 'currency', (x ->> 'next_on')::date)
    on conflict (dedupe) do nothing returning id into v_id;
    continue when v_id is null;
    n_new := n_new + 1;
    select id into v_sub from public.company_subscriptions where sync_key = x ->> 'key';
    -- 아는 곳에서 온, 금액과 주기가 적힌 결제는 바로 한 줄 만든다. 나머지는 사람이 고른다
    if v_sub is null and (x ->> 'known')::boolean and x ->> 'kind' in ('결제', '새 구독') and x ->> 'amount' is not null and x ->> 'cycle' is not null then
      perform set_config('app.subs_sync', '1', true);
      insert into public.company_subscriptions (name, plan, amount, currency, cycle, sync_key, memo)
      values (left(x ->> 'service', 80), coalesce(left(x ->> 'plan', 80), ''), 0, x ->> 'currency', x ->> 'cycle', x ->> 'key', '회사 메일의 결제 내역으로 자동 추가 · 회사와 쓰는 사람을 확인해 주세요') returning id into v_sub;
      perform set_config('app.subs_sync', '', true);
      v_lines := v_lines || E'\n· ' || left(x ->> 'service', 80) || ' — 새 구독';
    end if;
    if v_sub is not null and (x ->> 'known')::boolean then
      update public.company_sub_events set sub_id = v_sub where id = v_id;
      perform private.company_sub_event_apply(v_id);
      if x ->> 'kind' = '실패' then n_bad := n_bad + 1; v_lines := v_lines || E'\n· ' || left(x ->> 'service', 80) || ' — 결제 실패'; end if;
    elsif x ->> 'kind' in ('해지', '해지 예정') and v_sub is null
       or exists (select 1 from public.company_sub_events o where o.sync_key = x ->> 'key' and o.id <> v_id and o.state in ('확인 필요', '구독 아님')) then
      update public.company_sub_events set sub_id = v_sub where id = v_id;
    else
      update public.company_sub_events set sub_id = v_sub, state = '확인 필요' where id = v_id;
      n_ask := n_ask + 1; v_lines := v_lines || E'\n· ' || left(x ->> 'service', 80) || ' — 구독인지 확인';
    end if;
  end loop;
  if v_lines <> '' and not p_quiet then
    insert into public.notifications (user_id, kind, title, body, link)
    select p.id, '시스템', '프로그램 구독에 확인할 것이 있습니다', '■ 회사 메일에서 찾은 것' || v_lines, '/company?tab=subs'
      from public.profiles p where p.active and p.role = 'admin' and not p.is_agent;
  end if;
  return jsonb_build_object('new', n_new, 'ask', n_ask, 'failed', n_bad);
end $$;

-- 화면의 '구독으로 추가' · '구독 아님'
create or replace function public.company_sub_event_decide(p_event uuid, p_add boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.company_sub_events; v_sub uuid;
begin
  if not coalesce((select public.is_admin()), false) then raise exception '관리자만 할 수 있습니다.' using errcode = '42501'; end if;
  select * into e from public.company_sub_events where id = p_event and state = '확인 필요' for update;
  if e.id is null then raise exception '이미 처리한 항목입니다.'; end if;
  if not p_add then update public.company_sub_events set state = '구독 아님' where id = e.id; return; end if;
  select id into v_sub from public.company_subscriptions where sync_key = e.sync_key;
  if v_sub is null then
    perform set_config('app.subs_sync', '1', true);
    insert into public.company_subscriptions (name, plan, amount, currency, cycle, sync_key, active, created_by)
    values (e.service, coalesce(e.plan, ''), 0, coalesce(e.currency, 'KRW'), coalesce(e.cycle, '기타'), e.sync_key, true, (select auth.uid())) returning id into v_sub;
    perform set_config('app.subs_sync', '', true);
  end if;
  update public.company_sub_events set sub_id = v_sub where id = e.id;
  perform private.company_sub_event_apply(e.id);
end $$;

create or replace function private.company_subs_sync_tick(p_days int default 21, p_quiet boolean default false) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/subs-sync',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := jsonb_build_object('days', p_days, 'quiet', p_quiet), timeout_milliseconds := 140000);
end $$;
create or replace function public.company_subs_refresh() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce((select public.is_admin()), false) then raise exception '관리자만 할 수 있습니다.' using errcode = '42501'; end if;
  perform private.company_subs_sync_tick();
end $$;

-- 08:53 예약: 지난 결제일 넘기기 + 갱신 알림 (20261129020000 의 함수에 세 가지를 더함 — 끝나는 날 해지 · 메일로 확인하는 구독은 3일 기다림 · 계산한 날짜 표시)
create or replace function private.company_subscription_tick()
returns int language plpgsql security definer set search_path = '' as $$
declare today date := (now() at time zone 'Asia/Seoul')::date; names text; n int;
begin
  perform set_config('app.subs_sync', '1', true);
  update public.company_subscriptions set active = false, renew_on = null, updated_at = now() where active and ends_on is not null and ends_on < today;
  -- 지난 갱신일 → 오늘이거나 그 뒤의 가장 가까운 회차. 결제 메일이 오던 구독에 이번 메일이 없었으면 적어 둔다
  update public.company_subscriptions s
     set renew_on = n.d, renew_source = '계산', updated_at = now(),
         check_note = case when s.last_paid_on is not null and s.check_note = '' and s.last_paid_on < s.renew_on - 10 then to_char(s.renew_on, 'MM.DD') || ' 결제 메일이 오지 않았습니다' else s.check_note end
    from (
      select c.id, case when (c.renew_on + make_interval(months => c.k))::date < today
                        then (c.renew_on + make_interval(months => c.k + c.step))::date
                        else (c.renew_on + make_interval(months => c.k))::date end as d
        from (
          select x.id, x.renew_on, x.step,
                 ((extract(year from age(today, x.renew_on))::int * 12 + extract(month from age(today, x.renew_on))::int) / x.step) * x.step as k
            from (select id, renew_on, case cycle when '월' then 1 else 12 end as step
                    from public.company_subscriptions
                   where active and renew_on is not null and cycle in ('월', '연')
                     and renew_on < today - case when last_paid_on is not null then 3 else 0 end) x
        ) c
    ) n
   where s.id = n.id;
  perform set_config('app.subs_sync', '', true);
  select string_agg(format('· %s (%s) — %s 갱신', s.name, s.company, to_char(s.renew_on, 'MM/DD')), E'\n' order by s.renew_on, s.name), count(*)
    into names, n
    from public.company_subscriptions s
   where s.active and s.renew_on is not null and (s.renew_on - today = 3 or (s.cycle = '연' and s.renew_on - today = 14));
  if coalesce(n, 0) = 0 then return 0; end if;
  insert into public.notifications (user_id, kind, title, body, link)
  select p.id, '시스템', format('프로그램 구독 갱신 예정 %s건', n), E'■ 곧 갱신되는 구독\n' || names || E'\n계속 쓸지 확인해 주세요.', '/company?tab=subs'
    from public.profiles p where p.active and p.role = 'admin' and not p.is_agent;
  return n;
end $$;

revoke all on function private.company_subscription_manual(), private.company_sub_event_apply(uuid), private.company_subs_sync_tick(int, boolean) from public, anon, authenticated, service_role;
revoke all on function public.company_sub_events_put(jsonb, boolean), public.company_sub_event_decide(uuid, boolean), public.company_subs_refresh() from public, anon, authenticated;
grant execute on function public.company_sub_events_put(jsonb, boolean) to service_role;
grant execute on function public.company_sub_event_decide(uuid, boolean), public.company_subs_refresh() to authenticated;

-- 지금 목록을 메일과 잇는 이름표 · 두 번 적힌 줄 합치기(지우지 않고 감춤)
select set_config('app.subs_sync', '1', false);
update public.company_subscriptions s set merged_into = k.id, active = false
  from public.company_subscriptions k
 where s.merged_into is null and k.merged_into is null
   and (s.name, k.name) in (('도메인 thewklyn.com (Squarespace)', 'thewklyn.com 도메인 (Squarespace · Google 결제)'), ('네이버 클라우드 플랫폼', '[계정] 네이버 클라우드 플랫폼'));
update public.company_subscriptions s set merged_into = k.id
  from public.company_subscriptions k
 where s.name = 'YouTube Premium Lite' and s.company = '공통' and k.name = s.name and k.company = '더위클리' and s.merged_into is null;
update public.company_subscriptions s set sync_key = v.k
  from (values ('Supabase (wkly-erp)', 'supabase'), ('Figma Professional', 'figma'), ('ChatGPT Pro', 'chatgpt'), ('SketchUp Pro (Trimble)', 'sketchup'), ('Enscape Solo (Chaos)', 'enscape'),
    ('vaiv 바이브컴퍼니 NEW 베이직 플랜', 'vaiv'), ('Google Workspace Business Plus', 'google-workspace'), ('thewklyn.com 도메인 (Squarespace · Google 결제)', 'google-domain'),
    ('Google Cloud Platform & APIs', 'google-cloud'), ('Claude Pro (Anthropic)', 'claude'), ('아트리어 도메인 (3년, 도메인명 확인 필요)', 'shop:가비아')) v(n, k)
 where s.name = v.n and s.sync_key is null;
select set_config('app.subs_sync', '', false);

do $$ begin
  if not exists (select 1 from cron.job where jobname = 'company_subs_sync') then
    perform cron.schedule('company_subs_sync', '40 23 * * *', 'select private.company_subs_sync_tick()');
  end if;
end $$;
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('company-subs-sync', '협업·자료', 'PC', '관리자', '프로그램 구독이 회사 메일로 갱신되는지',
   E'회사 자료에서 ''프로그램 구독''을 엽니다.\n''지금 확인''을 누릅니다.\n메일에서 찾은 결제가 보이면 ''추가''나 ''구독 아님''을 누릅니다.',
   '마지막 확인 시각이 지금으로 바뀌고 빨간 오류 글이 없습니다.', '/company', '2026-12-25', 1290)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';

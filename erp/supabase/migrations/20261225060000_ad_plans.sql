-- 광고 집행안: 인트라넷에서 승인하고 멈춤 (2026-12-25 대표 '승인과 보고는 인트라넷으로 할 수 있도록 만들어' · '한달 광고비 200만원으로 완전 자동화로 광고를 집행해봐')
--  여기서는 승인과 기록만 한다. 돈을 쓰는 쪽(자동 집행)은 실행 직전마다 private.ad_plan_live() 를 보고, 없으면 아무것도 하지 않는다.
create table if not exists public.ad_plans (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  total integer not null check (total > 0),
  vat text not null default '' check (char_length(vat) <= 200),
  start_on date not null,
  end_on date not null,
  media jsonb not null default '[]' check (jsonb_typeof(media) = 'array'),
  goal text not null default '' check (char_length(goal) <= 1000),
  success text not null default '' check (char_length(success) <= 2000),
  creative_rules text not null default '' check (char_length(creative_rules) <= 4000),
  stop_rules text not null default '' check (char_length(stop_rules) <= 2000),
  tests jsonb not null default '[]' check (jsonb_typeof(tests) = 'array'), -- A/B 시험 순서 [{name, what, judge, days}]
  body text not null default '' check (char_length(body) <= 20000),
  samples jsonb not null default '[]' check (jsonb_typeof(samples) = 'array'),
  status text not null default '승인 대기' check (status in ('승인 대기', '승인', '반려', '멈춤', '바뀜')),
  created_at timestamptz not null default now(),
  decided_by uuid references public.profiles(id), decided_at timestamptz, decide_note text not null default '' check (char_length(decide_note) <= 1000),
  stopped_by uuid references public.profiles(id), stopped_at timestamptz,
  check (end_on >= start_on and end_on - start_on <= 92)
);
-- 기다리는 안과 승인된 안은 하나씩 (총액이 두 겹으로 잡히지 않게)
create unique index if not exists ad_plans_waiting_one on public.ad_plans ((1)) where status = '승인 대기';
create unique index if not exists ad_plans_approved_one on public.ad_plans ((1)) where status = '승인';
alter table public.ad_plans enable row level security;
revoke all on table public.ad_plans from anon, authenticated;
grant select on table public.ad_plans to authenticated;
grant select on table public.ad_plans to service_role;
create policy ad_plans_read on public.ad_plans for select to authenticated using ((select public.is_active_member()));

-- 올린 뒤에는 내용을 고칠 수 없음: 승인한 총액 · 기간이 곧 기록
create or replace function private.ad_plan_frozen()
returns trigger language plpgsql set search_path = '' as $$
declare v_keep text[] := array['status', 'decided_by', 'decided_at', 'decide_note', 'stopped_by', 'stopped_at'];
begin
  if (to_jsonb(new) - v_keep) is distinct from (to_jsonb(old) - v_keep) then raise exception '올린 집행안은 고칠 수 없습니다. 새 안으로 다시 올려 주세요.' using errcode = '42501'; end if;
  if old.status <> new.status and not ((old.status = '승인 대기' and new.status in ('승인', '반려', '바뀜')) or (old.status = '승인' and new.status = '멈춤')) then
    raise exception '이 집행안의 상태는 바꿀 수 없습니다.' using errcode = '42501'; end if;
  if old.decided_at is not null and (new.decided_at, new.decided_by, new.decide_note) is distinct from (old.decided_at, old.decided_by, old.decide_note) then raise exception '승인 기록은 고칠 수 없습니다.' using errcode = '42501'; end if;
  return new;
end $$;
create or replace trigger ad_plans_frozen before update on public.ad_plans for each row execute function private.ad_plan_frozen();

-- 집행안 올리기 (광고를 맡은 세션). 기다리던 앞 안은 '바뀜'으로 닫고 대표에게 알림(제목에 금액 없음)
create or replace function private.ad_plan_put(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; u uuid;
begin
  update public.ad_plans set status = '바뀜' where status = '승인 대기';
  insert into public.ad_plans (title, total, vat, start_on, end_on, media, goal, success, creative_rules, stop_rules, tests, body, samples)
  values (btrim(p ->> 'title'), (p ->> 'total')::int, coalesce(p ->> 'vat', ''), (p ->> 'start_on')::date, (p ->> 'end_on')::date, coalesce(p -> 'media', '[]'), coalesce(p ->> 'goal', ''), coalesce(p ->> 'success', ''),
    coalesce(p ->> 'creative_rules', ''), coalesce(p ->> 'stop_rules', ''), coalesce(p -> 'tests', '[]'), coalesce(p ->> 'body', ''), coalesce(p -> 'samples', '[]')) returning id into v_id;
  for u in select id from public.profiles where role = 'admin' and active and not coalesce(is_agent, false) loop
    perform public.notify(u, 'approval', '광고 집행안 승인을 기다립니다', btrim(p ->> 'title'), '/ads');
  end loop;
  return v_id;
end $$;

-- 승인 · 반려: 대표만. 화면에서 본 총액과 기간을 함께 받아 다르면 거절
create or replace function public.ad_plan_decide(p_id uuid, p_approve boolean, p_total int, p_start date, p_end date, p_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare v public.ad_plans;
begin
  if not exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin' and active and not coalesce(is_agent, false)) then raise exception '대표만 승인할 수 있습니다.' using errcode = '42501'; end if;
  select * into v from public.ad_plans where id = p_id for update;
  if v.id is null or v.status <> '승인 대기' then raise exception '이미 정했거나 바뀐 집행안입니다. 새로고침해 주세요.' using errcode = '55000'; end if;
  if p_approve is null then raise exception '승인과 반려 가운데 하나를 골라 주세요.' using errcode = '22023'; end if;
  if (v.total, v.start_on, v.end_on) is distinct from (p_total, p_start, p_end) then raise exception '보신 총액이나 기간이 지금 집행안과 다릅니다. 새로고침해 주세요.' using errcode = '55000'; end if;
  if p_approve and v.end_on < (now() at time zone 'Asia/Seoul')::date then raise exception '기간이 지난 집행안입니다.' using errcode = '55000'; end if;
  if p_approve and exists (select 1 from public.ad_plans where status = '승인' and end_on >= (now() at time zone 'Asia/Seoul')::date) then raise exception '승인된 집행안이 아직 진행 중입니다. 먼저 멈춘 뒤 승인해 주세요.' using errcode = '55000'; end if;
  -- 기간이 끝난 앞 안은 자리를 비움
  if p_approve then update public.ad_plans set status = '멈춤', stopped_at = now() where status = '승인'; end if;
  update public.ad_plans set status = case when p_approve then '승인' else '반려' end, decided_by = (select auth.uid()), decided_at = now(), decide_note = left(btrim(coalesce(p_note, '')), 1000) where id = p_id;
end $$;

-- 이미 멈춘 안이어도 오류를 내지 않음(오류는 긴급 정지까지 되돌림)
-- 멈추기: 활성 팀원 누구나 바로. 자동 운영의 긴급 정지도 함께 켬 (다시 켜기는 관리자만 · 기존 규칙)
create or replace function public.ad_plan_stop(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (select public.is_active_member()) then raise exception '로그인한 팀원만 멈출 수 있습니다.' using errcode = '42501'; end if;
  update public.ad_autopilot_settings set kill_switch = true, updated_by = (select auth.uid()), updated_at = now() where id = 1;
  update public.ad_plans set status = '멈춤', stopped_by = (select auth.uid()), stopped_at = now() where id = p_id and status = '승인';
end $$;

-- 자동 집행이 실행 직전에 볼 것: 승인됨 · 기간 안 · 멈추지 않음 · 긴급 정지 아님. 없으면 빈 결과
create or replace function private.ad_plan_live()
returns setof public.ad_plans language sql stable security definer set search_path = '' as $$
  select p.* from public.ad_plans p where p.status = '승인' and (now() at time zone 'Asia/Seoul')::date between p.start_on and p.end_on
    and not exists (select 1 from public.ad_autopilot_settings s where s.id = 1 and s.kill_switch)
$$;
revoke all on function private.ad_plan_frozen(), private.ad_plan_put(jsonb), private.ad_plan_live() from public, anon, authenticated;
revoke all on function public.ad_plan_decide(uuid, boolean, int, date, date, text), public.ad_plan_stop(uuid) from public, anon;
grant execute on function public.ad_plan_decide(uuid, boolean, int, date, date, text), public.ad_plan_stop(uuid) to authenticated;
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('ad-plan', '마케팅', 'PC · 휴대폰', '대표', '광고 집행안을 인트라넷에서 승인하고 멈추기', E'마케팅 › 광고·콘텐츠를 엽니다\n맨 위 광고 집행안의 총액과 기간을 봅니다\n승인을 누르고 창에서 다시 승인합니다', '승인한 사람과 시각이 남고 자동 집행 멈추기 단추가 보입니다', '/ads', '2026-12-25', 1282)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path;
notify pgrst, 'reload schema';

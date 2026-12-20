-- 안 붙은 메일 — 보낸 사람마다 한 번만 프로젝트 지정 (2026-12-20 대표 '제안 모두 실행해' — 관리자 보고서 '인트라넷 제안 (12/20)' 7번)
-- 잰 것: 지난 30일 거래 메일 656통 중 388통(상대 173곳)이 어느 프로젝트에도 안 붙음. 제목 · 본문에 프로젝트 이름이 없으면 자동 규칙이 붙이지 못한다.
-- 사람이 상대(보낸 사람)마다 한 번만 '이 사람 메일은 ○○ 프로젝트' 또는 '프로젝트와 무관'을 정하면 지난 메일 · 앞으로 올 메일에 적용한다.
-- 자동 규칙(연번 · 이름 맞춤 · 거래처 · 같은 대화)이 먼저이고, 그래도 안 붙은 메일에만 쓴다 — 정밀도 규칙 · 능력 지표 계산식은 건드리지 않는다.

-- 상대 주소: 우리가 보낸 메일이면 받는 사람, 아니면 보낸 사람 (능력 지표 '거래 메일' 계산과 같은 식)
create or replace function private.mail_other(p_from text, p_to text)
returns text language sql immutable set search_path = '' as $$
  select lower(btrim(regexp_replace(case when p_from ilike '%@thewklyn.com' then split_part(coalesce(p_to, ''), ',', 1) else coalesce(p_from, '') end, '^.*<|>.*$', '', 'g')))
$$;

-- 거래 메일의 상대인지: 사내 · 서비스 알림 주소는 뺀다 (능력 지표와 같은 목록 — 바꿀 때는 둘을 같이)
create or replace function private.mail_is_trade(p_other text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_other, '') <> '' and p_other not like '%@thewklyn.com'
     and p_other !~ '(no-?reply|notification|newsletter|mailer|bounce|billing|do-not-reply)'
     and split_part(p_other, '@', 2) not in ('github.com', 'google.com', 'resend.dev', 'mail.anthropic.com', 'slack.com', 'redditmail.com', 'business-updates.facebook.com', 'hometax.go.kr', 'adobe.com', 'email.figma.com', 'googlemail.com', 'supabase.com', 'cloudflare.com', 'notion.so', 'canva.com', 'linkedin.com', 'facebookmail.com', 'instagram.com', 'apple.com')
$$;
revoke all on function private.mail_other(text, text) from public, anon, authenticated;
revoke all on function private.mail_is_trade(text) from public, anon, authenticated;

-- 상대별 규칙: project = 이 프로젝트에 붙임 · ignore = 프로젝트와 무관(목록에서 뺌) · none = 규칙 없음(풀어 둔 것)
create table if not exists public.mail_sender_rules (
  addr text primary key,
  action text not null default 'project',
  project_id uuid references public.projects (id) on delete cascade,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mail_sender_rules_action_check check (action in ('project', 'ignore', 'none')),
  constraint mail_sender_rules_project_check check (action <> 'project' or project_id is not null),
  constraint mail_sender_rules_addr_check check (addr = lower(addr) and addr ~ '^[^@[:space:]]+@[^@[:space:]]+$' and char_length(addr) <= 254)
);
create index if not exists mail_sender_rules_project on public.mail_sender_rules (project_id);

alter table public.mail_sender_rules enable row level security;
revoke all on table public.mail_sender_rules from anon;
revoke insert, update, delete on table public.mail_sender_rules from authenticated;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'mail_sender_rules' and policyname = 'mail_sender_rules_read') then
    create policy mail_sender_rules_read on public.mail_sender_rules for select to authenticated using ((select public.is_active_member()));
  end if;
end $$;

-- 메일 → 프로젝트 자동 연결(private.mail_link)에 한 단계 더: 자동 규칙으로 못 붙였으면 상대 규칙을 본다.
-- 운영 본문을 읽어 '손으로 고친 것 덮어쓰기' 줄 바로 앞에 끼워 넣는다(다른 줄은 그대로 · 이미 들어 있으면 건너뜀).
do $do$
declare d text; d2 text;
begin
  d := pg_get_functiondef('private.mail_link'::regproc);
  if position('mail_sender_rules' in d) > 0 then return; end if;
  d2 := replace(d,
    $a$  new.project_ids := private.mail_apply_overrides(new.id, new.project_ids);$a$,
    $b$  if cardinality(new.project_ids) = 0 then
    new.project_ids := coalesce((select array[r.project_id] from public.mail_sender_rules r
                                  where r.addr = private.mail_other(new.from_addr, new.to_addr) and r.action = 'project' and r.project_id is not null), '{}');
  end if;
  new.project_ids := private.mail_apply_overrides(new.id, new.project_ids);$b$);
  if d2 = d then raise exception 'mail_link: 끼워 넣을 줄을 찾지 못했습니다'; end if;
  execute d2;
end $do$;

-- 안 붙은 메일을 상대별로: 건수 · 마지막 날짜 · 최근 제목(8개까지 · 화면이 겹치는 것을 빼고 3개) · 거래처 · 추천 프로젝트(그 상대의 다른 메일이 가장 많이 붙은 곳)
create or replace function public.mail_unlinked_senders(p_days integer default 90)
returns table (addr text, name text, n integer, n_all integer, last_at timestamptz, subjects text[], client_name text, suggest_project uuid, suggest_n integer)
language plpgsql stable security definer set search_path = '' as $$
declare v_days integer := least(greatest(coalesce(p_days, 90), 1), 3650);
begin
  if not public.is_active_member() then
    raise exception '팀원만 볼 수 있습니다.' using errcode = '42501';
  end if;
  return query
  with t as (
    select mi.sent_at, mi.subject, mi.from_name, mi.from_addr, mi.project_ids, mi.client_id, o.other
    from public.mail_index mi cross join lateral (select private.mail_other(mi.from_addr, mi.to_addr) as other) o
    where private.mail_is_trade(o.other)
  ), u as (
    select t.other,
           (count(*) filter (where cardinality(t.project_ids) = 0 and t.sent_at > now() - make_interval(days => v_days)))::integer as cnt,
           (count(*) filter (where cardinality(t.project_ids) = 0))::integer as cnt_all,
           max(t.sent_at) filter (where cardinality(t.project_ids) = 0) as last_sent,
           (array_agg(t.from_name order by t.sent_at desc) filter (where t.from_addr = t.other and coalesce(btrim(t.from_name), '') <> ''))[1] as nm,
           (array_agg(left(coalesce(nullif(btrim(t.subject), ''), '(제목 없음)'), 80) order by t.sent_at desc) filter (where cardinality(t.project_ids) = 0))[1:8] as subj,
           (array_agg(t.client_id) filter (where t.client_id is not null))[1] as client
    from t group by t.other
  ), s as (
    select x.other, x.pid, x.c, row_number() over (partition by x.other order by x.c desc, x.pid) as rn
    from (select t.other, p.pid, count(*)::integer as c from t cross join lateral unnest(t.project_ids) as p(pid) group by t.other, p.pid) x
  )
  select u.other, u.nm, u.cnt, u.cnt_all, u.last_sent, u.subj, k.name, s.pid, s.c
  from u
  left join public.clients k on k.id = u.client
  left join s on s.other = u.other and s.rn = 1
  where u.cnt > 0
    and not exists (select 1 from public.mail_sender_rules r where r.addr = u.other and r.action in ('project', 'ignore'))
  order by u.cnt desc, u.last_sent desc
  limit 300;
end $$;

-- 상대 규칙 정하기 · 바꾸기 · 풀기. 지난 메일에도 바로 적용한다.
--  project: 지금 안 붙은 그 상대의 메일을 그 프로젝트에 (자동 규칙 · 같은 대화로 이미 붙은 메일은 그대로)
--  ignore · none: 예전 규칙으로 붙었던 메일은 다시 계산 (자동으로 붙는 것 · 손으로 붙인 것은 다시 붙음)
create or replace function public.mail_sender_rule_set(p_addr text, p_action text, p_project uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_addr text := lower(btrim(coalesce(p_addr, '')));
  v_old public.mail_sender_rules;
  v_n integer := 0;
begin
  if not public.is_active_member() then
    raise exception '팀원만 고칠 수 있습니다.' using errcode = '42501';
  end if;
  if v_addr !~ '^[^@[:space:]]+@[^@[:space:]]+$' or char_length(v_addr) > 254 or v_addr like '%@thewklyn.com' then
    raise exception '메일 주소가 올바르지 않습니다.' using errcode = '22023';
  end if;
  if p_action is null or p_action not in ('project', 'ignore', 'none') then
    raise exception '고른 값이 올바르지 않습니다.' using errcode = '22023';
  end if;
  if p_action = 'project' and (p_project is null or not exists (select 1 from public.projects p where p.id = p_project)) then
    raise exception '프로젝트를 골라 주세요.' using errcode = '22023';
  end if;
  select * into v_old from public.mail_sender_rules where addr = v_addr for update;
  insert into public.mail_sender_rules (addr, action, project_id)
  values (v_addr, p_action, case when p_action = 'project' then p_project end)
  on conflict (addr) do update set action = excluded.action, project_id = excluded.project_id, created_by = (select auth.uid()), updated_at = now();
  -- 지난 메일 다시 계산.
  -- ① 예전 규칙의 프로젝트에만 붙어 있던 메일은 먼저 비운다(같은 대화의 메일끼리 서로를 따라 옛 프로젝트에 남는 것을 막음 · 이 칸은 트리거를 깨우지 않음)
  if v_old.action = 'project' and v_old.project_id is not null then
    update public.mail_index m set project_ids = '{}'
     where private.mail_other(m.from_addr, m.to_addr) = v_addr and m.project_ids = array[v_old.project_id];
  end if;
  -- ② 안 붙은 메일의 제목 칸을 같은 값으로 다시 적으면 트리거 mail_index_link(BEFORE UPDATE OF subject …)가 처음부터 다시 맞춘다
  --    (자동 규칙 → 같은 대화 → 상대 규칙 → 손으로 고친 것). synced_at 은 건드리지 않는다 — 연락처 후보 트리거(growth_mail_backfill)를 깨우기 때문.
  update public.mail_index m set subject = m.subject
   where private.mail_other(m.from_addr, m.to_addr) = v_addr and cardinality(m.project_ids) = 0;
  -- 돌려주는 수: 붙이기면 지금 그 프로젝트에 붙어 있는 이 상대의 메일, 그 밖에는 아직 안 붙은 메일
  select count(*)::integer into v_n from public.mail_index m
   where private.mail_other(m.from_addr, m.to_addr) = v_addr
     and case when p_action = 'project' then p_project = any(m.project_ids) else cardinality(m.project_ids) = 0 end;
  return v_n;
end $$;

revoke all on function public.mail_unlinked_senders(integer) from public, anon;
revoke all on function public.mail_sender_rule_set(text, text, uuid) from public, anon;
grant execute on function public.mail_unlinked_senders(integer) to authenticated;
grant execute on function public.mail_sender_rule_set(text, text, uuid) to authenticated;

-- 실사용 확인 목록에 한 줄 (실제 계정에서 눌러 봐야 아는 것)
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('mail-sender-rule', '알림 · 자동', 'PC', '누구나', '안 붙은 메일을 보낸 사람별로 프로젝트에 붙이기', E'프로젝트 › 대화 모아 보기 › ''메일''에서 ''안 붙은 메일''을 엽니다.\n아는 보낸 사람 줄에서 프로젝트를 고르고 ''붙이기''를 누릅니다.\n그 프로젝트의 대화 모아 보기 › 메일을 봅니다.', '그 사람의 지난 메일이 프로젝트에 보이고, 목록에서 그 줄이 사라집니다. 다음에 오는 메일도 저절로 붙습니다.', '/mail-links', '2026-12-20', 485)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

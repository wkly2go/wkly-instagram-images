-- 2026-12-25 대표 '회사자료실에 사업계획서 탭을만들어 각팀별 사업계획이 필요해 … 인트라넷에서 바로 ai를 활용해서 수정가능하도록 만들어 … 담당자를 지정하고'
-- business_plans(사업계획서) · business_plan_versions(이전 글) · business_plan_requests(담당 AI 의 수정안).
-- 본문은 운영 DB 에만 둔다(이 저장소는 공개 · gov_docs 와 같음). 담당 AI 는 수정안만 남기고, 문서는 사람이 반영을 눌러야 바뀐다.

create table if not exists public.business_plans (
  key text primary key check (key ~ '^[a-z0-9_-]{2,40}$'),
  title text not null,
  team text not null default '',
  company text not null default '공통',
  summary text not null default '',
  body text not null default '',
  admin_only boolean not null default true,
  agent_code text references public.api_agents(code) on update cascade on delete set null,
  agent_name text not null default '',
  model text not null default 'claude-opus-5-6',
  sort int not null default 0,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_via text not null default '직접' check (updated_via in ('직접', '담당 AI 수정안', '되돌리기')),
  updated_at timestamptz not null default now()
);
comment on table public.business_plans is '팀별 사업계획서(마크다운). admin_only 는 관리자에게만 보임 · 금액은 admin_only 문서에만 · 본문은 저장소에 넣지 않음';
comment on column public.business_plans.agent_code is '담당 AI(api_agents.code). 비어 있으면 agent_name 만(투자유치 전문 AI 처럼 채팅 쪽 AI)';

create table if not exists public.business_plan_versions (
  id bigint generated always as identity primary key,
  plan_key text not null references public.business_plans(key) on delete cascade,
  body text not null,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_via text not null default '직접',
  updated_at timestamptz not null,
  saved_at timestamptz not null default now()
);
create index if not exists business_plan_versions_plan_idx on public.business_plan_versions (plan_key, id desc);

create table if not exists public.business_plan_requests (
  id uuid primary key default gen_random_uuid(),
  plan_key text not null references public.business_plans(key) on delete cascade,
  instruction text not null check (char_length(instruction) between 1 and 4000),
  status text not null default '작성 중' check (status in ('작성 중', '제안', '의견', '반영', '거절', '실패')),
  summary text not null default '',
  edits jsonb not null default '[]'::jsonb,
  picked int[] not null default '{}',
  model text,
  usd numeric,
  requested_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  done_at timestamptz,
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz
);
comment on table public.business_plan_requests is '담당 AI 에게 맡긴 수정과 그 수정안. 의견 = 고칠 곳 없이 답만 · edits = [{op, heading, before, after, reason}]';
create index if not exists business_plan_requests_plan_idx on public.business_plan_requests (plan_key, created_at desc);
create unique index if not exists business_plan_requests_one_idx on public.business_plan_requests (plan_key) where status = '작성 중';

alter table public.business_plans enable row level security;
alter table public.business_plan_versions enable row level security;
alter table public.business_plan_requests enable row level security;
revoke all on public.business_plans, public.business_plan_versions, public.business_plan_requests from anon, authenticated;
grant select on public.business_plans, public.business_plan_versions, public.business_plan_requests to authenticated;
grant select, insert, update, delete on public.business_plans, public.business_plan_versions, public.business_plan_requests to service_role;
drop policy if exists business_plans_select on public.business_plans;
create policy business_plans_select on public.business_plans for select to authenticated
  using ((select public.is_admin()) or (not admin_only and (select public.is_active_member())));
drop policy if exists business_plan_versions_select on public.business_plan_versions;
create policy business_plan_versions_select on public.business_plan_versions for select to authenticated
  using (exists (select 1 from public.business_plans p where p.key = plan_key));
drop policy if exists business_plan_requests_select on public.business_plan_requests;
create policy business_plan_requests_select on public.business_plan_requests for select to authenticated
  using (exists (select 1 from public.business_plans p where p.key = plan_key));

-- 이전 글은 늘 남는다
create or replace function private.business_plan_keep() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if old.body is distinct from new.body and old.body <> '' then
    insert into public.business_plan_versions (plan_key, body, updated_by, updated_via, updated_at)
    values (old.key, old.body, old.updated_by, old.updated_via, old.updated_at);
  end if;
  return new;
end $$;
drop trigger if exists business_plan_keep on public.business_plans;
create trigger business_plan_keep before update on public.business_plans for each row execute function private.business_plan_keep();

-- 이 문서를 볼 수 있는 사람인가(= 고칠 수 있는 사람)
create or replace function private.business_plan_open(p_key text) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.business_plans p where p.key = p_key
    and ((select public.is_admin()) or (not p.admin_only and (select public.is_active_member()))))
$$;

/* 직접 고치기 · 되돌리기. p_seen = 화면에서 본 고친 시각(그 사이 바뀌었으면 덮어쓰지 않음) */
create or replace function public.business_plan_save(p_key text, p_body text, p_seen timestamptz, p_restore boolean default false) returns timestamptz
language plpgsql security definer set search_path to '' as $$
declare v_at timestamptz;
begin
  if not private.business_plan_open(p_key) then raise exception '이 사업계획서를 고칠 수 없습니다.'; end if;
  if char_length(btrim(coalesce(p_body, ''))) = 0 then raise exception '내용이 비어 있습니다.'; end if;
  if char_length(p_body) > 60000 then raise exception '글이 너무 깁니다(6만 자까지).'; end if;
  update public.business_plans set body = p_body, updated_by = auth.uid(), updated_at = now(),
    updated_via = case when p_restore then '되돌리기' else '직접' end
   where key = p_key and updated_at = p_seen returning updated_at into v_at;
  if v_at is null then raise exception '그 사이 다른 사람이 고쳤습니다. 화면을 새로 고친 뒤 다시 해 주세요.'; end if;
  return v_at;
end $$;

/* 담당 AI 를 부름 — 한 문서에 한 번에 하나 · 10분 넘게 멈춘 것은 실패로 닫음. 서버 함수 plan-writer 가 뒤에서 수정안을 만든다 */
create or replace function private.business_plan_start(p_key text, p_instruction text, p_by uuid) returns uuid
language plpgsql security definer set search_path to '' as $$
declare v_id uuid; v_sync text;
begin
  if char_length(btrim(coalesce(p_instruction, ''))) = 0 then raise exception '부탁할 내용을 적어 주세요.'; end if;
  update public.business_plan_requests set status = '실패', summary = '시간이 오래 걸려 멈췄습니다. 다시 맡겨 주세요.', done_at = now()
   where plan_key = p_key and status = '작성 중' and created_at < now() - interval '10 minutes';
  if exists (select 1 from public.business_plan_requests where plan_key = p_key and status = '작성 중') then
    raise exception '담당 AI 가 이 문서를 이미 고치고 있습니다. 끝난 뒤 다시 맡겨 주세요.';
  end if;
  select decrypted_secret into v_sync from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_sync is null then raise exception '담당 AI 연결이 준비되지 않았습니다.'; end if;
  insert into public.business_plan_requests (plan_key, instruction, requested_by) values (p_key, left(btrim(p_instruction), 4000), p_by) returning id into v_id;
  perform net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/plan-writer',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_sync),
    body := jsonb_build_object('id', v_id), timeout_milliseconds := 20000);
  return v_id;
end $$;

create or replace function public.business_plan_ask(p_key text, p_instruction text) returns uuid
language plpgsql security definer set search_path to '' as $$
begin
  if not private.business_plan_open(p_key) then raise exception '이 사업계획서를 고칠 수 없습니다.'; end if;
  return private.business_plan_start(p_key, p_instruction, auth.uid());
end $$;

/* 수정안 적용 (순수 계산): before 가 본문에 꼭 한 번 있을 때만 바꾼다. 못 하면 null */
create or replace function private.business_plan_apply(p_body text, p_edits jsonb, p_picked int[]) returns text
language plpgsql immutable set search_path to '' as $$
declare v text := p_body; e jsonb; i int; v_before text; v_after text; v_pos int;
begin
  foreach i in array p_picked loop
    e := p_edits -> i;
    if e is null then return null; end if;
    v_before := coalesce(e ->> 'before', ''); v_after := coalesce(e ->> 'after', '');
    if e ->> 'op' = 'add' then
      if v_before = '' then v := rtrim(v, E'\n ') || E'\n\n' || v_after;
      else
        -- before = 이 제목 줄 앞에 넣음 ('### …' 안쪽에 걸리지 않게 줄 첫머리만)
        v_pos := position(E'\n' || v_before || E'\n' in E'\n' || v || E'\n');
        if v_pos = 0 then v := rtrim(v, E'\n ') || E'\n\n' || v_after;
        else v := left(v, v_pos - 1) || v_after || E'\n\n' || substr(v, v_pos); end if;
      end if;
    else
      v_pos := position(v_before in v);
      if v_before = '' or v_pos = 0 or position(v_before in substr(v, v_pos + 1)) > 0 then return null; end if;
      v := left(v, v_pos - 1) || v_after || substr(v, v_pos + char_length(v_before));
    end if;
  end loop;
  return btrim(regexp_replace(v, E'\n{3,}', E'\n\n', 'g'), E'\n ') ;
end $$;

/* 반영(고른 것만) · 거절(고른 것 없음) */
create or replace function public.business_plan_decide(p_id uuid, p_picked int[]) returns text
language plpgsql security definer set search_path to '' as $$
declare r public.business_plan_requests; v_body text; v_new text;
begin
  select * into r from public.business_plan_requests where id = p_id for update;
  if not found or not private.business_plan_open(r.plan_key) then raise exception '이 수정안을 찾을 수 없습니다.'; end if;
  if r.status <> '제안' then raise exception '이미 처리한 수정안입니다.'; end if;
  if coalesce(array_length(p_picked, 1), 0) = 0 then
    update public.business_plan_requests set status = '거절', decided_by = auth.uid(), decided_at = now() where id = p_id;
    return '거절';
  end if;
  select body into v_body from public.business_plans where key = r.plan_key for update;
  v_new := private.business_plan_apply(v_body, r.edits, (select array_agg(distinct x order by x) from unnest(p_picked) x));
  if v_new is null then raise exception '수정안을 만든 뒤 문서가 바뀌어 반영할 수 없습니다. 담당 AI 에게 다시 맡겨 주세요.'; end if;
  update public.business_plans set body = v_new, updated_by = auth.uid(), updated_via = '담당 AI 수정안', updated_at = now() where key = r.plan_key;
  update public.business_plan_requests set status = '반영', picked = p_picked, decided_by = auth.uid(), decided_at = now() where id = p_id;
  return '반영';
end $$;

/* 담당 AI 가 읽는 것 (서버 함수만). 팀 문서에는 금액 자료를 주지 않는다 */
create or replace function public.business_plan_context(p_id uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'request', jsonb_build_object('instruction', r.instruction, 'status', r.status),
    'plan', to_jsonb(p) - 'updated_by',
    'agent', (select jsonb_build_object('name', a.name, 'model', a.model) from public.api_agents a where a.code = p.agent_code),
    'today', to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD'),
    'others', (select coalesce(jsonb_agg(jsonb_build_object('title', o.title, 'team', o.team, 'summary', o.summary) order by o.sort), '[]') from public.business_plans o where o.key <> p.key and (p.admin_only or not o.admin_only)),
    'facts', jsonb_build_object(
      'projects_this_year', (select jsonb_agg(x) from (select j.division, j.status, count(*) n from public.projects j where j.code ~ ('^[A-Z]{2}' || to_char(now() at time zone 'Asia/Seoul', 'YY')) and j.code !~ '0000' group by 1, 2 order by 1, 2) x),
      'projects_by_month', (select jsonb_agg(x) from (select j.division, substring(j.code from 3 for 4) ym, count(*) n from public.projects j where j.code ~ ('^[A-Z]{2}' || to_char(now() at time zone 'Asia/Seoul', 'YY')) and j.code !~ '0000' group by 1, 2 order by 1, 2) x),
      'web_inquiries', (select jsonb_agg(x) from (select to_char(coalesce(w.submitted_at, w.received_at) at time zone 'Asia/Seoul', 'YYYY-MM') ym, w.kind, count(*) n from public.web_inquiries w where not w.is_test group by 1, 2 order by 1, 2) x),
      'channels', (select jsonb_agg(x) from (select distinct on (m.media, m.metric) m.media, m.metric, m.day, m.value from public.channel_metrics m order by m.media, m.metric, m.day desc) x),
      'home_7days', (select jsonb_agg(x) from (select t.source, t.dim, t.name, sum((t.metrics ->> 'visitors')::numeric) visitors, sum((t.metrics ->> 'clicks')::numeric) clicks, sum((t.metrics ->> 'impressions')::numeric) impressions, count(distinct t.day) days from public.traffic_metrics t where t.day > current_date - 9 and (t.dim in ('total', 'portal') or (t.source = 'home' and t.dim = 'channel')) and t.source in ('home', 'gsc', 'gsc_art', 'bing') group by 1, 2, 3 order by 1, 2, 4 desc nulls last) x),
      'search_rank', (select jsonb_agg(x) from (select s.item, s.status, s.value from public.seo_checks s where s.checked_on = (select max(checked_on) from public.seo_checks) and s.item ~ '^Q[0-9]') x)
    ),
    'admin_docs', case when p.admin_only then (select jsonb_agg(jsonb_build_object('title', g.title, 'body', left(g.body, 14000)) order by g.sort) from public.gov_docs g where g.key in ('invest', 'plan2027', 'wkly_bp_3')) end
  )
  from public.business_plan_requests r join public.business_plans p on p.key = r.plan_key where r.id = p_id
$$;

revoke execute on function private.business_plan_keep(), private.business_plan_open(text), private.business_plan_apply(text, jsonb, int[]), private.business_plan_start(text, text, uuid) from public, anon, authenticated;
revoke execute on function public.business_plan_save(text, text, timestamptz, boolean), public.business_plan_ask(text, text), public.business_plan_decide(uuid, int[]), public.business_plan_context(uuid) from public, anon, authenticated;
grant execute on function public.business_plan_save(text, text, timestamptz, boolean), public.business_plan_ask(text, text), public.business_plan_decide(uuid, int[]) to authenticated;
grant execute on function public.business_plan_context(uuid) to service_role;

-- 담당 AI 에 쓸 새 모델 (요금은 앞 세대와 같음)
alter table public.api_agents drop constraint if exists api_agents_model_check;
alter table public.api_agents add constraint api_agents_model_check check (model in ('claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5', 'claude-opus-5-6', 'claude-fable-5-2'));
insert into public.ai_model_rates (model, input_usd, output_usd, cache_read_usd, cache_write_usd, note)
values ('claude-opus-5-6', 4, 20, 0.2, 5, '2026-12-25 가격표') on conflict (model) do nothing;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('business-plans', '회사 자료실', 'PC', '대표', '사업계획서를 담당 AI 로 고치기',
   E'협업·자료 › 회사 자료실 › 사업계획서를 엽니다.\n계획 하나를 고르고 ''담당 AI 에게 맡기기'' 칸에 고칠 내용을 적어 맡깁니다.\n수정안이 나오면 바꿀 곳을 고르고 ''고른 것 반영''을 누릅니다.\n''이전 글''에서 앞 내용으로 되돌려 봅니다.',
   '1~3분 뒤 지금 글과 바뀔 글이 나란히 보이고, 반영한 곳만 문서가 바뀝니다. 팀원에게는 경영총괄 · 투자유치 계획이 보이지 않습니다.', '/company?tab=plans', '2026-12-25', 1310)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';

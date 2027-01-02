-- 인턴은 승인받은 프로젝트만 (2027-01-02 대표 '인턴은 제한된 프로젝트만 열람 가능하고 승인 받은 프로젝트만 사용 가능하도록 만들어' · '승인은 부서장이 한다')
-- 방법: 직함이 '인턴'이면 계정을 늘 비활성으로 둔다 → 이미 있는 모든 잠금(표 · 보관함 · 서버 함수)이 그대로 걸림.
--       인턴이 쓰는 길은 아래 intern_* 함수뿐이고, 함수마다 승인받은 프로젝트인지 다시 확인한다.
--       직함을 인턴이 아닌 것으로 바꾸면 이 길이 닫히고, 관리자가 활성으로 바꾸면 팀원이 된다.
create table if not exists private.interns (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  stopped boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists private.intern_projects (
  intern_id uuid not null references private.interns(profile_id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz not null default now(),
  primary key (intern_id, project_id)
);
create table if not exists private.intern_asks (
  id uuid primary key default gen_random_uuid(),
  intern_id uuid not null references private.interns(profile_id) on delete cascade,
  body text not null check (char_length(body) between 1 and 200),
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists intern_asks_open on private.intern_asks (intern_id) where done_at is null;
alter table private.interns enable row level security;
alter table private.intern_projects enable row level security;
alter table private.intern_asks enable row level security;
revoke all on private.interns, private.intern_projects, private.intern_asks from public, anon, authenticated;

create or replace function private.intern_title(p_title text) returns boolean language sql immutable set search_path to '' as $$
  select coalesce(p_title, '') like '%인턴%' $$;

-- 직함이 인턴이면 늘 비활성 (관리자와 AI 는 제외) · 직함에 인턴을 넣고 빼는 것은 관리자만 (팀원이 잘못 적어 스스로 잠기지 않게)
create or replace function private.intern_mark() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if tg_op = 'UPDATE' and auth.uid() is not null and not public.is_admin() and private.intern_title(new.title) <> private.intern_title(old.title) then
    raise exception '인턴 직함은 관리자만 바꿀 수 있습니다.' using errcode = '42501';
  end if;
  if private.intern_title(new.title) and new.role is distinct from 'admin' and not coalesce(new.is_agent, false) then new.active := false; end if;
  return new;
end $$;
create or replace function private.intern_enroll() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if private.intern_title(new.title) and new.role is distinct from 'admin' and not coalesce(new.is_agent, false) then
    insert into private.interns (profile_id) values (new.id) on conflict do nothing;
  else delete from private.interns where profile_id = new.id; end if;
  return null;
end $$;
drop trigger if exists profiles_zz_intern on public.profiles;
create trigger profiles_zz_intern before insert or update on public.profiles for each row execute function private.intern_mark();
drop trigger if exists profiles_zz_intern_enroll on public.profiles;
create trigger profiles_zz_intern_enroll after insert or update on public.profiles for each row execute function private.intern_enroll();
-- 이미 있는 인턴: 쓰던 계정은 잠그고 명단에, 이미 꺼 둔(그만둔) 계정은 멈춘 채로 명단에
insert into private.interns (profile_id, stopped) select id, not active from public.profiles
  where private.intern_title(title) and role is distinct from 'admin' and not coalesce(is_agent, false) on conflict do nothing;
update public.profiles set active = false where active and id in (select profile_id from private.interns);

-- 지금 쓰고 있는 인턴인가
create or replace function private.intern_on(p_user uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from private.interns i join public.profiles p on p.id = i.profile_id
    where i.profile_id = p_user and not i.stopped and private.intern_title(p.title) and p.role is distinct from 'admin' and not coalesce(p.is_agent, false)) $$;
create or replace function private.intern_may(p_project uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select private.intern_on(auth.uid()) and exists (select 1 from private.intern_projects x where x.intern_id = auth.uid() and x.project_id = p_project) $$;
-- 승인하는 사람: 그 인턴이 든 부서의 부서장, 그리고 관리자
create or replace function private.intern_boss(p_intern uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select public.is_admin() or (public.is_active_member() and exists (select 1 from public.departments d where d.lead_id = auth.uid() and p_intern = any (d.member_ids))) $$;

/** 인턴 화면에 필요한 것 한 번에 (인턴이 아니면 null) — 금액 · 거래처 · 드라이브 주소 · 프로젝트 설명은 넣지 않음 */
create or replace function public.intern_desk() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_me uuid := auth.uid();
begin
  if not private.intern_on(v_me) then return null; end if;
  return jsonb_build_object(
    'me', (select jsonb_build_object('id', p.id, 'name', p.name, 'title', p.title) from public.profiles p where p.id = v_me),
    'boss', (select b.name from public.departments d join public.profiles b on b.id = d.lead_id where v_me = any (d.member_ids) and b.active and not coalesce(b.is_agent, false) order by d.sort limit 1),
    'ask', (select a.body from private.intern_asks a where a.intern_id = v_me and a.done_at is null),
    'projects', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'code', p.code, 'name', p.name, 'status', p.status, 'start', p.start_date, 'end', p.end_date, 'place', p.location) order by p.end_date nulls last, p.name)
      from private.intern_projects x join public.projects p on p.id = x.project_id where x.intern_id = v_me), '[]'),
    'tasks', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'project', t.project_id, 'title', t.title, 'status', t.status, 'start', t.start_date, 'due', t.due_date, 'who', a.name,
        'mine', (t.assignee_id is not distinct from v_me or t.created_by is not distinct from v_me)) order by (t.status = '완료'), t.due_date nulls last, t.created_at)
      from private.intern_projects x join public.tasks t on t.project_id = x.project_id left join public.profiles a on a.id = t.assignee_id
      where x.intern_id = v_me and (t.status <> '완료' or t.completed_at > now() - interval '14 days')), '[]'),
    'logs', coalesce((select jsonb_agg(to_jsonb(l)) from (select w.id, w.log_date as day, w.content, w.project_id as project from public.work_logs w
      where w.user_id = v_me and (w.project_id is null or private.intern_may(w.project_id)) order by w.log_date desc, w.created_at desc limit 30) l), '[]'));
end $$;

create or replace function public.intern_task_add(p_project uuid, p_title text, p_due date default null) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_id uuid;
begin
  if not private.intern_may(p_project) then raise exception '승인받은 프로젝트가 아닙니다.' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 200 then raise exception '할 일을 200자 안으로 적어 주세요.' using errcode = '22023'; end if;
  insert into public.tasks (project_id, title, assignee_id, created_by, due_date) values (p_project, btrim(p_title), auth.uid(), auth.uid(), p_due) returning id into v_id;
  return v_id;
end $$;

-- 내 할 일만 상태를 바꿈 (담당이 나이거나 내가 만든 것 · 승인받은 프로젝트 안에서)
create or replace function public.intern_task_set(p_task uuid, p_status text) returns void language plpgsql security definer set search_path to '' as $$
begin
  if p_status is null or p_status not in ('할 일', '진행 중', '완료') then raise exception '상태를 확인해 주세요.' using errcode = '22023'; end if;
  update public.tasks t set status = p_status where t.id = p_task and (t.assignee_id = auth.uid() or t.created_by = auth.uid()) and private.intern_may(t.project_id);
  if not found then raise exception '내 할 일만 바꿀 수 있습니다.' using errcode = '42501'; end if;
end $$;

create or replace function public.intern_log_add(p_project uuid, p_content text) returns void language plpgsql security definer set search_path to '' as $$
begin
  if not private.intern_may(p_project) then raise exception '승인받은 프로젝트가 아닙니다.' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_content, ''))) not between 1 and 1000 then raise exception '한 일을 1,000자 안으로 적어 주세요.' using errcode = '22023'; end if;
  insert into public.work_logs (user_id, kind, content, project_id) values (auth.uid(), '업무', btrim(p_content), p_project);
end $$;

-- 프로젝트 이름을 보여 주지 않으므로 글로 신청 (열린 신청은 한 번에 하나) → 부서장에게 알림
create or replace function public.intern_ask(p_body text) returns void language plpgsql security definer set search_path to '' as $$
declare v_me uuid := auth.uid(); v_to uuid; v_name text;
begin
  if not private.intern_on(v_me) then raise exception '신청할 수 없는 계정입니다.' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 200 then raise exception '필요한 프로젝트를 200자 안으로 적어 주세요.' using errcode = '22023'; end if;
  insert into private.intern_asks (intern_id, body) values (v_me, btrim(p_body)) on conflict do nothing;
  if not found then raise exception '이미 신청했습니다. 승인을 기다려 주세요.'; end if;
  select name into v_name from public.profiles where id = v_me;
  for v_to in select distinct d.lead_id from public.departments d join public.profiles b on b.id = d.lead_id and b.active and not coalesce(b.is_agent, false) where v_me = any (d.member_ids)
    union select a.id from public.profiles a where a.role = 'admin' and a.active and not coalesce(a.is_agent, false)
      and not exists (select 1 from public.departments d join public.profiles b on b.id = d.lead_id and b.active and not coalesce(b.is_agent, false) where v_me = any (d.member_ids))
  loop perform public.notify(v_to, '승인', '인턴 프로젝트 신청', coalesce(v_name, '인턴') || ' · ' || btrim(p_body), '/team'); end loop;
end $$;

/** 내가 승인하는 인턴들 (없으면 빈 목록) */
create or replace function public.intern_list() returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'title', p.title, 'stopped', i.stopped,
    'dept', (select d.name from public.departments d where p.id = any (d.member_ids) order by d.sort limit 1),
    'ask', (select a.body from private.intern_asks a where a.intern_id = p.id and a.done_at is null),
    'projects', coalesce((select jsonb_agg(x.project_id) from private.intern_projects x where x.intern_id = p.id), '[]')) order by p.name), '[]')
  from private.interns i join public.profiles p on p.id = i.profile_id where private.intern_boss(p.id) $$;

create or replace function public.intern_project_set(p_intern uuid, p_project uuid, p_on boolean) returns void language plpgsql security definer set search_path to '' as $$
begin
  if not private.intern_boss(p_intern) then raise exception '이 인턴의 부서장만 승인할 수 있습니다.' using errcode = '42501'; end if;
  if not exists (select 1 from private.interns where profile_id = p_intern) then raise exception '인턴을 찾을 수 없습니다.' using errcode = '22023'; end if;
  if coalesce(p_on, false) then
    insert into private.intern_projects (intern_id, project_id, approved_by) values (p_intern, p_project, auth.uid()) on conflict do nothing;
    update private.intern_asks set done_at = now() where intern_id = p_intern and done_at is null;
  else delete from private.intern_projects where intern_id = p_intern and project_id = p_project; end if;
end $$;

-- 신청을 승인 없이 닫기 · 이용 멈추기와 다시 열기
create or replace function public.intern_ask_close(p_intern uuid) returns void language plpgsql security definer set search_path to '' as $$
begin
  if not private.intern_boss(p_intern) then raise exception '이 인턴의 부서장만 할 수 있습니다.' using errcode = '42501'; end if;
  update private.intern_asks set done_at = now() where intern_id = p_intern and done_at is null;
end $$;
create or replace function public.intern_stop(p_intern uuid, p_stop boolean) returns void language plpgsql security definer set search_path to '' as $$
begin
  if not private.intern_boss(p_intern) then raise exception '이 인턴의 부서장만 할 수 있습니다.' using errcode = '42501'; end if;
  update private.interns set stopped = coalesce(p_stop, true) where profile_id = p_intern;
end $$;

do $$ declare f text; begin
  foreach f in array array['private.intern_title(text)', 'private.intern_mark()', 'private.intern_enroll()', 'private.intern_on(uuid)', 'private.intern_may(uuid)', 'private.intern_boss(uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f); end loop;
  foreach f in array array['public.intern_desk()', 'public.intern_task_add(uuid,text,date)', 'public.intern_task_set(uuid,text)', 'public.intern_log_add(uuid,text)', 'public.intern_ask(text)',
    'public.intern_list()', 'public.intern_project_set(uuid,uuid,boolean)', 'public.intern_ask_close(uuid)', 'public.intern_stop(uuid,boolean)'] loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f); end loop;
end $$;

-- ── 비활성 계정에게 열려 있던 옛 길 막기 (인턴이 로그인할 수 있게 되므로 함께) ──
-- 리서치 도구: 화면에서 쓰지 않음(서버 · 예약 작업만) → 로그인한 사람에게서 거둠
do $$ declare f text; begin
  foreach f in array array['research_deep_poll(bigint)', 'research_deep_start(text,text,boolean)', 'public_data_get(text,jsonb,text)', 'juso_search(text,text)', 'research_keys_status()', 'notify_due_tasks()'] loop
    if to_regprocedure('public.' || f) is not null then execute format('revoke execute on function public.%s from public, anon, authenticated', f); end if;
  end loop;
end $$;
-- 내 줄 쓰기: 활성 팀원만 (기존 규칙에 더해 한 번 더 확인)
do $$ declare t text; begin
  foreach t in array array['work_plans', 'notes', 'weekly_reports', 'meeting_minutes'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists %I on public.%I', t || '_members_only', t);
      execute format('create policy %I on public.%I as restrictive for all to authenticated using ((select public.is_active_member())) with check ((select public.is_active_member()))', t || '_members_only', t);
    end if;
  end loop;
end $$;
-- 현장 기록 합치기: 본문은 그대로 두고 활성 팀원인지 확인하는 겉 함수를 씌움
do $$ begin
  if to_regprocedure('public.field_survey_merge(text,text,text,jsonb)') is not null and to_regprocedure('private.field_survey_merge_run(text,text,text,jsonb)') is null then
    alter function public.field_survey_merge(text, text, text, jsonb) set schema private;
    alter function private.field_survey_merge(text, text, text, jsonb) rename to field_survey_merge_run;
    revoke all on function private.field_survey_merge_run(text, text, text, jsonb) from public, anon, authenticated;
    execute $f$create function public.field_survey_merge(p_project text, p_kind text, p_id text, p_data jsonb) returns jsonb language plpgsql security definer set search_path to '' as $b$
      begin
        if auth.uid() is not null and not public.is_active_member() then raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501'; end if;
        return private.field_survey_merge_run(p_project, p_kind, p_id, p_data);
      end $b$ $f$;
    revoke all on function public.field_survey_merge(text, text, text, jsonb) from public, anon;
    grant execute on function public.field_survey_merge(text, text, text, jsonb) to authenticated, service_role;
  end if;
end $$;
-- 직함만 바꿔 비활성이 된 때에도 사업계획서 승인을 거둠 (예전에는 active 칸을 직접 바꾼 때만)
do $$ begin
  if to_regprocedure('private.planbox_left()') is not null then
    drop trigger if exists profiles_planbox_left on public.profiles;
    create trigger profiles_planbox_left after update on public.profiles for each row when (old.active and not new.active) execute function private.planbox_left();
  end if;
end $$;

-- 대시보드의 '개선할 것': 매일 보고가 넣고, 사람이 '반영'을 누르면 바로 적용 (2026-12-25 대표 '개선사항을 바로 확인하고 반영할 수 있게만들어')
--  제작 규칙: 반영한 동안 새 릴스 지시서를 쓸 때 함께 읽힘(함수 video-worker) / 첫 3초 규칙: app_settings reel_hook 을 켬 / 할 일: 누른 사람의 오늘 할 일로
--  광고비가 나가는 일은 여기에 넣지 않는다(집행안 승인만). 저절로 반영되는 길을 만들지 말 것
create table if not exists public.content_improvements (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  title text not null check (char_length(title) between 1 and 200),
  why text not null default '' check (char_length(why) <= 500),
  action text not null check (action in ('제작 규칙', '첫 3초 규칙', '할 일')),
  url text check (url is null or (url like 'https://%' and char_length(url) <= 500)),
  status text not null default '제안' check (status in ('제안', '반영', '넘김')),
  task_id uuid references public.tasks (id) on delete set null,
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (day, title)
);
create index if not exists content_improvements_status on public.content_improvements (status, day desc);
alter table public.content_improvements enable row level security;
revoke all on table public.content_improvements from anon, authenticated;
grant select on table public.content_improvements to authenticated;
grant all on table public.content_improvements to service_role;
create policy content_improvements_read on public.content_improvements for select to authenticated using ((select public.is_active_member()));

-- 반영 · 넘김 · 되돌리기. 제작에 걸리는 두 가지는 검수자와 관리자만, 할 일은 팀원 누구나. AI 계정은 못 누름
create or replace function public.content_improve(p_id uuid, p_to text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.content_improvements; v_me uuid := (select auth.uid()); v_task uuid;
begin
  if not exists (select 1 from public.profiles p where p.id = v_me and p.active and not coalesce(p.is_agent, false)) then raise exception '로그인한 팀원만 할 수 있습니다.' using errcode = '42501'; end if;
  if p_to is null or p_to not in ('제안', '반영', '넘김') then raise exception '알 수 없는 상태입니다.' using errcode = '22023'; end if;
  select * into v from public.content_improvements where id = p_id for update;
  if not found then raise exception '개선할 것을 찾지 못했습니다.' using errcode = 'P0002'; end if;
  if v.action <> '할 일' and not private.review_is_reviewer(v_me) then raise exception '제작 규칙은 검수자와 관리자만 바꿀 수 있습니다.' using errcode = '42501'; end if;
  if v.status = p_to then return; end if;
  if v.task_id is not null then raise exception '이미 할 일로 만들었습니다. 할 일에서 고쳐 주세요.' using errcode = '22023'; end if;
  if v.action = '첫 3초 규칙' and (p_to = '반영' or v.status = '반영') then
    insert into public.app_settings (key, value, updated_at) values ('reel_hook', jsonb_build_object('on', p_to = '반영'), now())
    on conflict (key) do update set value = excluded.value, updated_at = now();
  elsif v.action = '할 일' and p_to = '반영' then
    insert into public.tasks (title, assignee_id, due_date, status, memo, created_by, origin_ref)
    values (v.title, v_me, (now() at time zone 'Asia/Seoul')::date, '할 일', nullif(concat_ws(E'\n', nullif(v.why, ''), v.url), ''), v_me, 'improve:' || v.id) returning id into v_task;
  end if;
  update public.content_improvements set status = p_to, task_id = v_task, decided_by = case when p_to = '제안' then null else v_me end, decided_at = case when p_to = '제안' then null else now() end where id = p_id;
end $$;
revoke all on function public.content_improve(uuid, text) from public, anon;
grant execute on function public.content_improve(uuid, text) to authenticated;

-- 매일 보고가 부름. items: [{title, why, action, url}] 를 함께 넣으면 '개선할 것'에 단추와 함께 보임.
--  이미 제안 중이거나 반영 중인 같은 제목, 이미 켜진 첫 3초 규칙은 다시 넣지 않음. 사람이 정한 것은 건드리지 않음
create or replace function private.content_report_put(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.content_reports (day, good, bad, next, body)
  values ((p ->> 'day')::date, btrim(coalesce(p ->> 'good', '')), btrim(coalesce(p ->> 'bad', '')), btrim(coalesce(p ->> 'next', '')), btrim(coalesce(p ->> 'body', '')))
  on conflict (day) do update set good = excluded.good, bad = excluded.bad, next = excluded.next, body = excluded.body, updated_at = now();
  insert into public.content_improvements (day, title, why, action, url)
  select (p ->> 'day')::date, btrim(x ->> 'title'), btrim(coalesce(x ->> 'why', '')), coalesce(nullif(x ->> 'action', ''), '할 일'), nullif(btrim(x ->> 'url'), '')
  from jsonb_array_elements(case when jsonb_typeof(p -> 'items') = 'array' then p -> 'items' else '[]'::jsonb end) x
  where not exists (select 1 from public.content_improvements i where i.title = btrim(x ->> 'title') and i.status in ('제안', '반영') and i.task_id is null)
    and not (x ->> 'action' = '첫 3초 규칙' and (exists (select 1 from public.app_settings s where s.key = 'reel_hook' and s.value ->> 'on' = 'true')
      or exists (select 1 from public.content_improvements i where i.action = '첫 3초 규칙' and i.status = '제안')))
  on conflict (day, title) do nothing;
end $$;
revoke all on function private.content_report_put(jsonb) from public, anon, authenticated;
notify pgrst, 'reload schema';

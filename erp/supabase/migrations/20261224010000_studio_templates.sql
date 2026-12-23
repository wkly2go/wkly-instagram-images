-- 콘텐츠 제작실 › 저장해 둔 템플릿 (2026-12-23 대표 '인트라넷에서 저장된 템플릿에 맞춰 제작 가능하도록 만들어 템플릿을 고를 수도있게 만들어')
--  - 캐러셀: 지금 인스타그램 디자인 네 가지의 장 구성(과 원하면 적어 둔 글). 사진은 담지 않는다. 확정 전 새 디자인은 담지 못한다.
--  - 촬영 영상 릴스: 구성 · 길이 · 지시 · 멘트 먼저 보기.
--  - 고르면 새 콘텐츠에 복사될 뿐이라, 템플릿을 지워도 이미 만든 것은 그대로다. 고르기가 제작을 저절로 시작하지 않는다.
create table public.studio_templates (
  id uuid primary key,
  kind text not null check (kind in ('carousel', 'reel')),
  series text check (series in ('interview', 'venue', 'tour', 'trend')),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  body jsonb not null check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 200000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references public.profiles (id) on delete set null,
  constraint studio_templates_shape check (case kind
    when 'carousel' then series is not null and body -> 'classic' is not distinct from 'true'::jsonb
      and jsonb_typeof(body -> 'pages') is not distinct from 'array' and jsonb_array_length(body -> 'pages') between 2 and 20
      and body -> 'photos' is not distinct from '{}'::jsonb
    else series is null and coalesce(body ->> 'template' in ('cuts', 'walkthrough', 'detail'), false) and coalesce(body -> 'target_seconds' in ('30', '45', '60'), false)
      and jsonb_typeof(body -> 'review_script') is not distinct from 'boolean' and jsonb_typeof(body -> 'instructions') is not distinct from 'string'
      and char_length(body ->> 'instructions') <= 2000 end)
);
create index studio_templates_list on public.studio_templates (kind, created_at desc) where removed_at is null;
create index studio_templates_created_by on public.studio_templates (created_by);
create index studio_templates_removed_by on public.studio_templates (removed_by);
alter table public.studio_templates enable row level security;
create policy studio_templates_read on public.studio_templates for select to authenticated
  using ((select public.is_active_member()) and removed_at is null);
revoke all on public.studio_templates from anon, authenticated;
grant select on public.studio_templates to authenticated;

create function public.studio_template_save(p_id uuid, p_kind text, p_series text, p_name text, p_body jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid());
begin
  if not private.review_person(v_me) then raise exception '템플릿을 저장할 수 없는 계정입니다.' using errcode = '42501'; end if;
  if coalesce(char_length(btrim(p_name)), 0) not between 1 and 60 then raise exception '템플릿 이름을 60자 안으로 적어 주세요.' using errcode = '22023'; end if;
  if exists (select 1 from public.studio_templates where kind = p_kind and lower(btrim(name)) = lower(btrim(p_name)) and removed_at is null) then
    raise exception '같은 이름의 템플릿이 있습니다. 다른 이름을 적어 주세요.' using errcode = '22023';
  end if;
  insert into public.studio_templates (id, kind, series, name, body, created_by) values (p_id, p_kind, p_series, btrim(p_name), p_body, v_me);
end $$;
revoke all on function public.studio_template_save(uuid, text, text, text, jsonb) from public, anon;
grant execute on function public.studio_template_save(uuid, text, text, text, jsonb) to authenticated;

-- 지우기 · 되돌리기는 다른 제작실 자료와 같은 함수로 (20261223220000 에 'template' 만 더함)
create or replace function public.content_trash_put(p_kind text, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_admin boolean := (select public.is_admin());
  j public.video_edit_jobs; g public.growth_items; s public.studio_items; r public.content_reviews; a public.content_ads; t public.studio_templates;
begin
  if not private.review_person(v_me) then raise exception '지울 수 없는 계정입니다.' using errcode = '42501'; end if;
  if p_kind = 'video' then
    select * into j from public.video_edit_jobs where id = p_id and removed_at is null for update;
    if not found then raise exception '이미 지웠거나 없는 자료입니다.' using errcode = '22023'; end if;
    if not v_admin and j.created_by is distinct from v_me then raise exception '요청한 사람과 관리자만 지울 수 있습니다.' using errcode = '42501'; end if;
    -- 맥이 멈춰 40분 넘게 '편집 중'인 것은 지울 수 있음 (agent_video_job_claim 과 같은 기준)
    if j.status = '편집 중' and j.claimed_at > now() - interval '40 minutes' then raise exception '편집하는 중에는 지울 수 없습니다. 끝난 뒤 지워 주세요.' using errcode = '22023'; end if;
    update public.video_edit_jobs set removed_at = now(), removed_by = v_me,
      status = case when status in ('완료', '실패', '취소') then status else '취소' end, finished_at = coalesce(finished_at, now()) where id = p_id;
  elsif p_kind = 'text' then
    perform pg_advisory_xact_lock(hashtextextended(p_id::text, 7)); -- 인스타그램 게시(growth_ig_publish_prepare)와 겹치지 않게
    select * into g from public.growth_items where id = p_id and kind = 'content' and removed_at is null for update;
    if not found then raise exception '이미 지웠거나 없는 자료입니다.' using errcode = '22023'; end if;
    if not v_admin and g.owner_id is distinct from v_me then raise exception '담당자와 관리자만 지울 수 있습니다.' using errcode = '42501'; end if;
    if g.status = '발행 기록'
       or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(g.document -> 'versions') = 'array' then g.document -> 'versions' else '[]'::jsonb end) v
                   where v ->> 'status' = '발행' or coalesce(v ->> 'publication_url', '') <> '' or coalesce(v ->> 'external_id', '') <> '')
       or exists (select 1 from private.growth_ig_publish p where p.item_id = p_id and p.state in ('started', 'published')) then
      raise exception '발행한 글은 기록으로 남겨 지울 수 없습니다.' using errcode = '22023';
    end if;
    if g.campaign_id is not null then raise exception '광고 캠페인과 연결된 글입니다. 연결을 ''미연결''로 저장한 뒤 지워 주세요.' using errcode = '22023'; end if;
    -- 저장 번호를 올려, 이 글을 열어 둔 다른 화면의 저장 · 게시가 거절되게
    update public.growth_items set removed_at = now(), removed_by = v_me, revision = revision + 1 where id = p_id;
  elsif p_kind = 'studio' then
    select * into s from public.studio_items where id = p_id and removed_at is null for update;
    if not found then raise exception '이미 지웠거나 없는 자료입니다.' using errcode = '22023'; end if;
    if not v_admin and s.created_by is distinct from v_me then raise exception '만든 사람과 관리자만 지울 수 있습니다.' using errcode = '42501'; end if;
    update public.studio_items set removed_at = now(), removed_by = v_me where id = p_id;
  elsif p_kind = 'review' then
    select * into r from public.content_reviews where id = p_id and status <> '내림' for update;
    if not found then raise exception '이미 지웠거나 없는 자료입니다.' using errcode = '22023'; end if;
    if not v_admin and r.created_by is distinct from v_me then raise exception '올린 사람과 관리자만 지울 수 있습니다.' using errcode = '42501'; end if;
    if r.status = '게시함' then raise exception '게시한 콘텐츠는 기록으로 남겨 지울 수 없습니다.' using errcode = '22023'; end if;
    if exists (select 1 from public.content_ads c where c.review_id = p_id and c.status <> '내림') then raise exception '이 콘텐츠로 준비한 광고가 있습니다. 광고를 먼저 지워 주세요.' using errcode = '22023'; end if;
    update public.content_reviews set status = '내림', removed_from = r.status, removed_at = now(), removed_by = v_me, updated_at = now() where id = p_id;
  elsif p_kind = 'ad' then
    select * into a from public.content_ads where id = p_id and status <> '내림' for update;
    if not found then raise exception '이미 지웠거나 없는 자료입니다.' using errcode = '22023'; end if;
    if not v_admin and a.created_by is distinct from v_me then raise exception '만든 사람과 관리자만 지울 수 있습니다.' using errcode = '42501'; end if;
    if a.status in ('켜짐', '만드는 중') then raise exception '켜진 광고는 먼저 꺼 주세요. 만드는 중인 광고는 끝난 뒤 지울 수 있습니다.' using errcode = '22023'; end if;
    update public.content_ads set status = '내림', removed_from = a.status, removed_at = now(), removed_by = v_me, updated_at = now() where id = p_id;
  elsif p_kind = 'template' then
    select * into t from public.studio_templates where id = p_id and removed_at is null for update;
    if not found then raise exception '이미 지웠거나 없는 자료입니다.' using errcode = '22023'; end if;
    if not v_admin and t.created_by is distinct from v_me then raise exception '만든 사람과 관리자만 지울 수 있습니다.' using errcode = '42501'; end if;
    update public.studio_templates set removed_at = now(), removed_by = v_me where id = p_id;
  else raise exception '자료 종류를 확인해 주세요.' using errcode = '22023';
  end if;
end $$;

create or replace function public.content_trash_restore(p_kind text, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); v_admin boolean := (select public.is_admin());
begin
  if not private.review_person(v_me) then raise exception '되돌릴 수 없는 계정입니다.' using errcode = '42501'; end if;
  if p_kind = 'video' then
    update public.video_edit_jobs set removed_at = null, removed_by = null where id = p_id and removed_at is not null and (v_admin or created_by = v_me);
  elsif p_kind = 'text' then
    update public.growth_items set removed_at = null, removed_by = null where id = p_id and removed_at is not null and (v_admin or owner_id = v_me);
  elsif p_kind = 'studio' then
    update public.studio_items set removed_at = null, removed_by = null where id = p_id and removed_at is not null and (v_admin or created_by = v_me);
  elsif p_kind = 'review' then
    update public.content_reviews set status = coalesce(removed_from, '검수 대기'), removed_from = null, removed_at = null, removed_by = null, updated_at = now()
     where id = p_id and status = '내림' and (v_admin or created_by = v_me);
  elsif p_kind = 'ad' then
    if exists (select 1 from public.content_ads c join public.content_reviews r on r.id = c.review_id where c.id = p_id and r.status = '내림') then
      raise exception '이 광고의 콘텐츠도 지워져 있습니다. 콘텐츠를 먼저 되돌려 주세요.' using errcode = '22023';
    end if;
    update public.content_ads set status = case when coalesce(removed_from, '승인 요청') = '승인 요청' then '준비' else removed_from end, removed_from = null, removed_at = null, removed_by = null, updated_at = now()
     where id = p_id and status = '내림' and (v_admin or created_by = v_me);
  elsif p_kind = 'template' then
    update public.studio_templates set removed_at = null, removed_by = null where id = p_id and removed_at is not null and (v_admin or created_by = v_me);
  else raise exception '자료 종류를 확인해 주세요.' using errcode = '22023';
  end if;
  if not found then raise exception '이미 되돌렸거나, 만든 사람과 관리자만 되돌릴 수 있는 자료입니다.' using errcode = '42501'; end if;
end $$;

-- '지운 자료' 목록: 최근 것부터 300개. can = 내가 되돌릴 수 있는지
create or replace function public.content_trash_list()
returns table (kind text, id uuid, title text, removed_at timestamptz, removed_by uuid, can boolean)
language sql stable security definer set search_path = '' as $$
  with me as (select (select auth.uid()) as uid, (select public.is_admin()) as admin), t as (
    select 'video' as kind, j.id, j.title, j.removed_at, j.removed_by, j.created_by as owner from public.video_edit_jobs j where j.removed_at is not null
    union all select 'text', g.id, g.title, g.removed_at, g.removed_by, g.owner_id from public.growth_items g where g.removed_at is not null
    union all select 'studio', s.id, s.title, s.removed_at, s.removed_by, s.created_by from public.studio_items s where s.removed_at is not null
    union all select 'review', r.id, r.title, coalesce(r.removed_at, r.updated_at), r.removed_by, r.created_by from public.content_reviews r where r.status = '내림'
    union all select 'ad', a.id, r.title, coalesce(a.removed_at, a.updated_at), a.removed_by, a.created_by from public.content_ads a join public.content_reviews r on r.id = a.review_id where a.status = '내림'
    union all select 'template', p.id, p.name, p.removed_at, p.removed_by, p.created_by from public.studio_templates p where p.removed_at is not null
  )
  select t.kind, t.id, t.title, t.removed_at, t.removed_by, me.admin or t.owner is not distinct from me.uid
    from t, me where private.review_person(me.uid) order by t.removed_at desc limit 300
$$;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-template', '마케팅', 'PC', '모두', '템플릿을 저장하고 골라서 만들 수 있는지',
   E'콘텐츠 제작실 › 제작 › 캐러셀에서 만든 게시물을 열고 ''템플릿으로 저장''을 누릅니다.\n이름을 적고 ''저장''을 누릅니다.\n캐러셀 목록의 ''템플릿 고르기''에서 저장한 것을 고르고 ''이 템플릿으로 만들기''를 누릅니다.',
   '저장한 것과 같은 장 구성으로 새 게시물이 열리고, 사진 자리는 비어 있습니다.', '/review?m=carousel', '2026-12-23', 1270)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

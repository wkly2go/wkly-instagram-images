-- 콘텐츠 제작실 › 지우기와 되돌리기 (2026-12-23 대표 '인트라넷의 자료 삭제 가능하게만들어')
-- 지우면 목록에서만 사라지고 '지운 자료'에서 되돌린다. 자료 · 보관함 파일 · 드라이브 파일은 이 함수로 지워지지 않는다.
--  - 지울 수 있는 사람: 만든 사람(글은 담당자)과 관리자. 되돌리기도 같다.
--  - 지우지 않는 것: 게시한 콘텐츠 · 발행한 글 · 켜진 광고 · 편집 중인 영상. 남은 광고가 있는 콘텐츠는 광고부터.
--  - 되돌려도 저절로 나가는 것은 없다: 대기 중이던 영상 요청은 '취소', 승인을 기다리던 광고는 '준비'로 돌아온다.

alter table public.video_edit_jobs add column if not exists removed_at timestamptz, add column if not exists removed_by uuid references public.profiles (id) on delete set null;
alter table public.growth_items add column if not exists removed_at timestamptz, add column if not exists removed_by uuid references public.profiles (id) on delete set null;
alter table public.studio_items add column if not exists removed_by uuid references public.profiles (id) on delete set null;
alter table public.content_reviews add column if not exists removed_at timestamptz, add column if not exists removed_by uuid references public.profiles (id) on delete set null, add column if not exists removed_from text;
alter table public.content_ads add column if not exists removed_at timestamptz, add column if not exists removed_by uuid references public.profiles (id) on delete set null, add column if not exists removed_from text;

-- 읽기에서 빼면 목록 · 주간 달력 · 마케팅 숫자(모두 부르는 사람 권한으로 읽음)에서 한꺼번에 빠진다
alter policy video_edit_jobs_read on public.video_edit_jobs
  using ((select public.is_active_member()) and removed_at is null);
alter policy growth_read on public.growth_items
  using ((select public.is_active_member()) and removed_at is null);

create or replace function public.content_trash_put(p_kind text, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_admin boolean := (select public.is_admin());
  j public.video_edit_jobs; g public.growth_items; s public.studio_items; r public.content_reviews; a public.content_ads;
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
  )
  select t.kind, t.id, t.title, t.removed_at, t.removed_by, me.admin or t.owner is not distinct from me.uid
    from t, me where private.review_person(me.uid) order by t.removed_at desc limit 300
$$;

-- 앞서 쓰던 지우기 · 내리기도 같은 규칙으로 (열어 둔 예전 화면이 부름)
create or replace function public.studio_item_remove(p_id uuid)
returns void language sql security definer set search_path = '' as $$ select public.content_trash_put('studio', p_id) $$;
create or replace function public.content_review_remove(p_id uuid)
returns void language sql security definer set search_path = '' as $$ select public.content_trash_put('review', p_id) $$;
create or replace function public.content_ad_remove(p_id uuid)
returns void language sql security definer set search_path = '' as $$ select public.content_trash_put('ad', p_id) $$;

revoke all on function public.content_trash_put(text, uuid), public.content_trash_restore(text, uuid), public.content_trash_list() from public, anon;
grant execute on function public.content_trash_put(text, uuid), public.content_trash_restore(text, uuid), public.content_trash_list() to authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-trash', '제작실', 'PC', '모두', '영상 요청을 지우고 되돌릴 수 있는지',
   E'''제작'' › ''촬영 영상 편집''의 요청 기록에서 필요 없는 요청의 휴지통을 누르고 ''확인''을 누릅니다.\n위의 ''지운 자료''를 누릅니다.\n그 요청의 ''되돌리기''를 누릅니다.',
   '지우면 목록에서 사라지고, 되돌리면 다시 보입니다. 드라이브 파일은 그대로 있습니다.', '/review', '2026-12-23', 1260)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

-- 콘텐츠 제작실: 어디에 배포했는지 링크로 · 드랍한 게시물은 일주일 뒤 삭제 (2026-12-24)
--  대표 '제작실에 배포된 자료는 배포완료로 표시하고 어떤 매체애 배포했는지 링크와함께 표기하고 개발실에서 배포한 자료도 동일하게 표기해'
--       '제작과정에서 드랍된 게시물은 별도로 표시하고 일주일지나면 삭제해'

-- ── ① 배포한 매체와 링크. 릴스를 세 채널에 올린 기록은 그대로 reel_posts, 그 밖(홈페이지 · 피드 · 여러 글)은 여기
create or replace function private.post_media(p_url text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_url ~ '^https://(www\.)?instagram\.com/.' then 'instagram'
    when p_url ~ '^https://(((www|m)\.)?youtube\.com|youtu\.be)/.' then 'youtube'
    when p_url ~ '^https://((www|vt|vm)\.)?tiktok\.com/.' then 'tiktok'
    when p_url ~ '^https://((www\.)?thewklyn\.com|wkly\.imweb\.me)/.' then 'homepage' end
$$;

create table if not exists public.content_posts (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.content_reviews (id) on delete cascade,
  media text not null check (media in ('instagram', 'youtube', 'tiktok', 'homepage')),
  -- 한 묶음에 글이 여럿일 때 무엇인지 (팝업 아이템 이름 등)
  label text not null default '' check (char_length(label) <= 120),
  url text not null unique check (char_length(url) <= 500 and url ~ '^https://'),
  posted_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists content_posts_review_idx on public.content_posts (review_id);
create index if not exists content_posts_created_by_idx on public.content_posts (created_by);
alter table public.content_posts enable row level security;
revoke all on table public.content_posts from anon, authenticated;
grant select on table public.content_posts to authenticated;
grant all on table public.content_posts to service_role;
create policy content_posts_read on public.content_posts for select to authenticated using ((select public.is_active_member()));

-- 이미 적힌 주소인지 (어느 항목인지 돌려줌)
create or replace function private.post_url_review(p_url text)
returns uuid language sql stable security definer set search_path = '' as $$
  select coalesce((select review_id from public.content_posts where url = p_url), (select review_id from public.reel_posts where url = p_url limit 1),
    (select id from public.content_reviews where posted_url = p_url and status = '게시함' limit 1))
$$;

-- 한 줄 적기. 채널에 올린 기록이 있는 릴스는 그 채널의 기록으로 적어 '남은 채널에 배포하기'로 두 번 올라가지 않게
create or replace function private.content_post_write(p_review uuid, p_url text, p_label text, p_at timestamptz, p_by uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_url text := btrim(coalesce(p_url, '')); v_media text := private.post_media(btrim(coalesce(p_url, ''))); r public.content_reviews;
begin
  if v_media is null then raise exception '인스타그램, 유튜브, 틱톡, 더위클리 홈페이지 주소만 적을 수 있습니다.' using errcode = '22023'; end if;
  select * into r from public.content_reviews where id = p_review and status = '게시함' for update;
  if not found then raise exception '배포완료로 표시한 콘텐츠에만 적을 수 있습니다.' using errcode = '22023'; end if;
  if private.post_url_review(v_url) is not null then raise exception '이미 적어 둔 주소입니다.' using errcode = '23505'; end if;
  if r.kind = '릴스' and v_media <> 'homepage' and exists (select 1 from public.reel_posts p where p.review_id = r.id)
     and not exists (select 1 from public.reel_posts p where p.review_id = r.id and p.service = v_media and p.status <> '실패') then
    insert into public.reel_posts (review_id, version, service, via, status, url, created_by) values (r.id, r.version, v_media, 'hand', '올림', v_url, p_by);
  else
    insert into public.content_posts (review_id, media, label, url, posted_at, created_by) values (r.id, v_media, left(btrim(coalesce(p_label, '')), 120), v_url, coalesce(p_at, now()), p_by);
  end if;
end $$;

create or replace function public.content_post_add(p_review uuid, p_url text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid());
begin
  if not private.review_person(v_me) then raise exception '게시 기록을 남길 수 없는 계정입니다.' using errcode = '42501'; end if;
  perform private.content_post_write(p_review, p_url, '', now(), v_me);
end $$;
-- 잘못 적은 주소 빼기 (적은 사람 · 관리자). 채널에 올린 기록은 빼지 않음
create or replace function public.content_post_remove(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.content_posts where id = p_id and private.review_person((select auth.uid())) and ((select public.is_admin()) or created_by = (select auth.uid()));
  if not found then raise exception '적은 사람과 관리자만 뺄 수 있습니다.' using errcode = '42501'; end if;
end $$;

-- 개발실(채팅)에서 배포한 것 적기. 아무 데도 올리지 않는다. 게시한 세션이 공개를 확인한 뒤 한 번 부른다(다시 불러도 두 번 적히지 않음)
--  p: { title, kind(릴스·피드·홈페이지 …), posted_at, by, caption, folder(촬영 폴더), review(이미 있는 항목), links: [{ url, label }] }
--  이미 적힌 주소가 하나라도 있으면 그 항목에 나머지 주소만 더한다
create or replace function private.content_posted_record(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_by uuid := (p ->> 'by')::uuid; v_at timestamptz := (p ->> 'posted_at')::timestamptz; v_kind text := coalesce(p ->> 'kind', '피드');
  v_links jsonb := p -> 'links'; v_id uuid := (p ->> 'review')::uuid; x record;
begin
  if not private.review_person(v_by) then raise exception '적는 사람이 필요합니다.' using errcode = '42501'; end if;
  if v_at is null or v_at > now() then raise exception '올린 시각이 필요합니다.' using errcode = '22023'; end if;
  if coalesce(jsonb_typeof(v_links), '') <> 'array' or jsonb_array_length(v_links) = 0 then raise exception '게시물 주소가 필요합니다.' using errcode = '22023'; end if;
  if v_id is null then select private.post_url_review(l ->> 'url') into v_id from jsonb_array_elements(v_links) l where private.post_url_review(l ->> 'url') is not null limit 1; end if;
  if v_id is null and v_kind = '릴스' then
    v_id := private.reel_posted_record((p - 'links') || jsonb_build_object('urls', (select jsonb_object_agg(m, u) from (
      select distinct on (private.post_media(l ->> 'url')) private.post_media(l ->> 'url') m, l ->> 'url' u from jsonb_array_elements(v_links) l where private.post_media(l ->> 'url') in ('instagram', 'youtube', 'tiktok')) s)));
  elsif v_id is null then
    insert into public.content_reviews (title, kind, caption, status, created_by, source_folder, posted_at)
      values (left(btrim(p ->> 'title'), 80), v_kind, left(btrim(coalesce(p ->> 'caption', '')), 5000), '게시함', v_by, p ->> 'folder', v_at) returning id into v_id;
  else
    update public.content_reviews set status = '게시함', posted_at = coalesce(posted_at, v_at), updated_at = now() where id = v_id and status in ('승인', '게시함');
    if not found then raise exception '승인된 콘텐츠에만 적을 수 있습니다.' using errcode = '22023'; end if;
  end if;
  for x in select l ->> 'url' as url, l ->> 'label' as label from jsonb_array_elements(v_links) l loop
    if private.post_url_review(btrim(x.url)) is null then perform private.content_post_write(v_id, x.url, x.label, v_at, v_by);
    elsif private.post_url_review(btrim(x.url)) <> v_id then raise exception '다른 항목에 적힌 주소입니다: %', x.url using errcode = '23505'; end if;
  end loop;
  return v_id;
end $$;

-- ── ② 드랍한 게시물: 되살릴 수 있는 일주일이 지나면 삭제. 광고 · 템플릿은 저절로 지우지 않는다
--  이 기능이 켜지기 전에 지워 둔 것은 켜진 날부터 일주일을 센다
create table if not exists private.content_drop_start (one boolean primary key default true check (one), since timestamptz not null default now());
insert into private.content_drop_start default values on conflict do nothing;
alter table private.content_drop_start enable row level security;
-- 지운 뒤의 기록 (무엇을 언제. 드라이브 휴지통에서 되찾을 때 쓸 파일 번호 포함)
create table if not exists private.content_drop_log (
  id bigint generated always as identity primary key,
  kind text not null, item_id uuid not null, title text not null, removed_at timestamptz not null, purged_at timestamptz not null default now(), detail jsonb not null default '{}'
);
alter table private.content_drop_log enable row level security;
-- 검수 항목은 드라이브 '올리기' 폴더가 다시 들어오지 않게 껍데기만 남긴다
alter table public.content_reviews add column if not exists purged_at timestamptz;

create or replace function private.content_drops()
returns table (kind text, id uuid, title text, removed_at timestamptz, removed_by uuid, owner uuid, drop_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select t.kind, t.id, t.title, t.removed_at, t.removed_by, t.owner, greatest(t.removed_at, (select since from private.content_drop_start)) + interval '7 days' from (
    select 'video' as kind, j.id, j.title, j.removed_at, j.removed_by, j.created_by as owner from public.video_edit_jobs j where j.removed_at is not null
    union all select 'text', g.id, g.title, g.removed_at, g.removed_by, g.owner_id from public.growth_items g where g.removed_at is not null
    union all select 'studio', s.id, s.title, s.removed_at, s.removed_by, s.created_by from public.studio_items s where s.removed_at is not null
    union all select 'review', r.id, r.title, coalesce(r.removed_at, r.updated_at), r.removed_by, r.created_by from public.content_reviews r where r.status = '내림' and r.purged_at is null
  ) t
$$;
create or replace function private.content_drop_at(p_kind text, p_id uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$ select d.drop_at from private.content_drops() d where d.kind = p_kind and d.id = p_id $$;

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
    -- 검수 · 배포에 쓰이는 완성본은 그 항목이 먼저 (일주일 뒤 파일까지 지워지므로)
    if exists (select 1 from public.content_reviews c where c.reel_job_id = p_id and c.status = '게시함') then raise exception '배포한 영상은 기록으로 남겨 드랍할 수 없습니다.' using errcode = '22023'; end if;
    if exists (select 1 from public.content_reviews c where c.reel_job_id = p_id and c.status <> '내림') then raise exception '검수에 올린 영상입니다. 검수 항목을 먼저 드랍해 주세요.' using errcode = '22023'; end if;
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
  if private.content_drop_at(p_kind, p_id) <= now() then raise exception '일주일이 지나 지워진 게시물이라 되살릴 수 없습니다.' using errcode = '22023'; end if;
  if p_kind = 'video' then
    update public.video_edit_jobs set removed_at = null, removed_by = null where id = p_id and removed_at is not null and (v_admin or created_by = v_me);
  elsif p_kind = 'text' then
    update public.growth_items set removed_at = null, removed_by = null where id = p_id and removed_at is not null and (v_admin or owner_id = v_me);
  elsif p_kind = 'studio' then
    update public.studio_items set removed_at = null, removed_by = null where id = p_id and removed_at is not null and (v_admin or created_by = v_me);
  elsif p_kind = 'review' then
    update public.content_reviews set status = coalesce(removed_from, '검수 대기'), removed_from = null, removed_at = null, removed_by = null, updated_at = now()
     where id = p_id and status = '내림' and purged_at is null and (v_admin or created_by = v_me);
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

-- 드랍한 게시물 목록 (drop_at = 삭제 예정일, 광고 · 템플릿은 없음)
create or replace function public.content_drop_list()
returns table (kind text, id uuid, title text, removed_at timestamptz, removed_by uuid, can boolean, drop_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with me as (select (select auth.uid()) as uid, (select public.is_admin()) as admin), t as (
    select * from private.content_drops()
    union all select 'ad', a.id, r.title, coalesce(a.removed_at, a.updated_at), a.removed_by, a.created_by, null from public.content_ads a join public.content_reviews r on r.id = a.review_id where a.status = '내림'
    union all select 'template', p.id, p.name, p.removed_at, p.removed_by, p.created_by, null from public.studio_templates p where p.removed_at is not null
  )
  select t.kind, t.id, t.title, t.removed_at, t.removed_by, (me.admin or t.owner is not distinct from me.uid) and coalesce(t.drop_at > now(), true), t.drop_at
    from t, me where private.review_person(me.uid) order by t.removed_at desc limit 300
$$;

-- 한 버전이 배포되면, 그 버전까지 오느라 만든 앞 버전들은 저절로 드랍 (만드는 중인 것 · 검수에 있는 것 · 나중에 만든 것은 그대로)
create or replace function private.content_drop_older(p_job uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with recursive fam as (
    select j.id, j.parent_id from public.video_edit_jobs j where j.id = p_job
    union select o.id, o.parent_id from public.video_edit_jobs o join fam on o.id = fam.parent_id or o.parent_id = fam.id
  ) update public.video_edit_jobs o set removed_at = now(), removed_by = null
      from public.video_edit_jobs me where me.id = p_job and o.id in (select id from fam) and o.id <> p_job and o.created_at < me.created_at
       and o.removed_at is null and o.status in ('완료', '실패', '취소')
       and not exists (select 1 from public.content_reviews c where c.reel_job_id = o.id and c.status <> '내림');
  get diagnostics n = row_count;
  return n;
end $$;
create or replace function private.content_posted_drop()
returns trigger language plpgsql security definer set search_path = '' as $$
begin perform private.content_drop_older(new.reel_job_id); return null; end $$;
create or replace trigger content_reviews_drop_older after update of status on public.content_reviews
  for each row when (new.status = '게시함' and old.status <> '게시함' and new.reel_job_id is not null) execute function private.content_posted_drop();

-- 안내 말만 바꿈 (20261224070000)
create or replace function public.reel_review_save(p_job uuid, p_user uuid, p_title text, p_caption text, p_path text, p_size bigint, p_drive text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_job public.video_edit_jobs; r public.content_reviews;
begin
  if not private.review_person(p_user) then raise exception '팀원만 할 수 있습니다.' using errcode = '42501'; end if;
  select * into v_job from public.video_edit_jobs where id = p_job and status = '완료' and removed_at is null for update;
  if not found then raise exception '완성된 릴스가 아닙니다.' using errcode = '22023'; end if;
  select * into r from public.content_reviews where reel_job_id = p_job;
  if found then
    if r.status = '내림' then raise exception '드랍한 릴스입니다. ''드랍한 게시물''에서 되살려 주세요.' using errcode = '22023'; end if;
    return r.id;
  end if;
  insert into public.content_reviews (title, kind, caption, created_by, reel_job_id) values (left(btrim(p_title), 80), '릴스', left(btrim(p_caption), 5000), v_job.created_by, p_job) returning * into r;
  insert into public.content_review_files (review_id, version, sort, name, mime, size, path, drive_file_id)
    values (r.id, 1, 1, left(btrim(p_title), 190) || '.mp4', 'video/mp4', greatest(p_size, 1), p_path, p_drive);
  insert into public.content_review_notes (review_id, version, user_id, kind) values (r.id, 1, p_user, '올림');
  perform private.review_notify_reviewers(r.id, '검수 요청: ' || r.title, '릴스 완성본이 올라왔습니다.', p_user);
  return r.id;
end $$;

-- 서버 함수 review-sync 만: 일주일이 지난 것과 함께 지울 파일. 촬영 원본 · 제작 원본 사진 · 사람이 드라이브에 넣은 폴더는 넣지 않는다
create or replace function public.content_drop_due()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.o), '[]'::jsonb) from (
    select jsonb_build_object('kind', d.kind, 'id', d.id, 'title', d.title, 'bucket', case d.kind when 'video' then 'video-edits' when 'studio' then 'studio-photos' when 'review' then 'review-files' end,
      'paths', coalesce(case d.kind
        when 'video' then (select jsonb_agg(distinct f.p) from public.video_edit_jobs j, unnest(array[j.preview_path, j.plan -> 'cover' ->> 'path', 'previews/' || j.id || '.jpg', 'previews/' || j.id || '-clips.mp4', 'previews/' || j.id || '-voice.m4a', 'previews/' || j.id || '-photos.jpg']) f (p)
          where j.id = d.id and f.p like 'previews/%' and not exists (select 1 from public.video_edit_jobs o where o.id <> j.id and (o.preview_path = f.p or strpos(o.plan::text, f.p) > 0)))
        when 'studio' then (select jsonb_agg(h.path) from public.studio_photos h where h.item_id = d.id)
        when 'review' then (select jsonb_agg(h.path) from public.content_review_files h where h.review_id = d.id and h.path is not null) end, '[]'::jsonb),
      'result', case when d.kind = 'video' then (select j.result_path from public.video_edit_jobs j where j.id = d.id) end,
      'folder', case when d.kind = 'review' then (select r.drive_folder_id from public.content_reviews r where r.id = d.id and r.created_by is not null) end) as o
    from private.content_drops() d
    where d.drop_at <= now()
      and not (d.kind = 'video' and (exists (select 1 from public.content_reviews c where c.reel_job_id = d.id and c.status <> '내림')
        or exists (select 1 from public.video_edit_jobs k where k.parent_id = d.id and k.removed_at is null and k.status in ('대기', '편집 중', '멘트 확인'))))
      -- 원본 사진이 아직 드라이브로 옮겨지지 않은 콘텐츠는 옮겨진 뒤에
      and not (d.kind = 'studio' and exists (select 1 from public.studio_photos h where h.item_id = d.id and h.orig_path is not null))
      and not (d.kind = 'text' and exists (select 1 from private.growth_ig_publish p where p.item_id = d.id and p.state in ('started', 'published')))
    order by d.drop_at limit 10) x
$$;
create or replace function public.content_drop_done(p_kind text, p_id uuid, p_detail jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare d record;
begin
  select * into d from private.content_drops() x where x.kind = p_kind and x.id = p_id;
  if not found or d.drop_at > now() then raise exception '아직 지울 때가 아닙니다.' using errcode = '22023'; end if;
  insert into private.content_drop_log (kind, item_id, title, removed_at, detail) values (p_kind, p_id, d.title, d.removed_at, coalesce(p_detail, '{}'::jsonb));
  if p_kind = 'video' then
    update public.video_edit_jobs set parent_id = null where parent_id = p_id;
    delete from public.video_edit_jobs where id = p_id;
  elsif p_kind = 'text' then
    delete from private.growth_ig_publish where item_id = p_id;
    delete from public.growth_revisions where item_id = p_id;
    delete from public.growth_items where id = p_id;
  elsif p_kind = 'studio' then delete from public.studio_items where id = p_id;
  else
    delete from public.content_review_notes where review_id = p_id;
    delete from public.content_review_files where review_id = p_id;
    update public.content_reviews set caption = '', reel_job_id = null, purged_at = now() where id = p_id;
  end if;
end $$;

revoke all on function private.post_media(text), private.post_url_review(text), private.content_post_write(uuid, text, text, timestamptz, uuid), private.content_posted_record(jsonb),
  private.content_drops(), private.content_drop_at(text, uuid), private.content_drop_older(uuid), private.content_posted_drop() from public, anon, authenticated, service_role;
revoke all on function public.content_post_add(uuid, text), public.content_post_remove(uuid), public.content_drop_list(), public.content_drop_due(), public.content_drop_done(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.content_post_add(uuid, text), public.content_post_remove(uuid), public.content_drop_list() to authenticated;
grant execute on function public.content_drop_due(), public.content_drop_done(text, uuid, jsonb) to service_role;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-drop-week', '마케팅', 'PC', '대표', '드랍한 게시물이 일주일 뒤 지워지는지',
   E'콘텐츠 제작실 오른쪽 위 ''드랍한 게시물''을 엽니다.\n삭제 예정일이 지난 게시물이 목록에서 사라졌는지 봅니다.\n드라이브 휴지통에 그 완성본이 있고, 촬영 원본 폴더는 그대로인지 봅니다.',
   '예정일이 지난 것만 사라지고, 완성본은 드라이브 휴지통에 30일 동안 남아 있습니다.', '/review?s=trash', '2026-12-25', 1279)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

-- 콘텐츠 제작실 › 제작 › 팝업 스케줄 · 팝업 아이템 (2026-12-25 대표 '이것도 인트라넷 콘텐츠 제작소에 넣어' · '팝업 아이템 진행하고 인트라넷에 콘텐츠 제작소에도 업데이트해')
--  팝업 하나(doc)에 홈페이지 팝업 스케줄 글과 팝업 아이템 여러 건이 함께 들어 있어 이름 · 장소 · 기간을 한 번만 적음
--  - 홈페이지에 옮길 글은 검수에 보낸 그때의 글(home_doc · item_doc)만 씀
--  - 메일 발송과 홈페이지 게시는 사람이 함. 여기서는 허락 상태와 올린 주소만 적음
--  - 받은 메일 본문과 개인 연락처는 넣지 말 것. 실제 팝업 자료는 공개 저장소에 적지 말 것(운영 DB 에만)
create table if not exists public.popups (
  id uuid primary key,
  doc jsonb not null check (jsonb_typeof(doc) = 'object' and pg_column_size(doc) < 200000),
  starts date,
  ends date,
  revision integer not null default 1,
  permit text not null default '요청 전' check (permit in ('요청 전', '요청함', '허락', '거절', '필요 없음')),
  permit_at timestamptz,
  permit_note text not null default '' check (length(permit_note) <= 300),
  home_review_id uuid unique references public.content_reviews (id) on delete set null,
  home_doc jsonb,
  item_review_id uuid unique references public.content_reviews (id) on delete set null,
  item_doc jsonb,
  links jsonb not null default '{}' check (jsonb_typeof(links) = 'object'), -- 올린 주소: 'home' 은 팝업 스케줄, 그 밖은 아이템 번호
  drive_folder_id text,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  removed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz
);
create index if not exists popups_open on public.popups (starts desc) where removed_at is null;
create index if not exists popups_created_by_idx on public.popups (created_by);
create index if not exists popups_updated_by_idx on public.popups (updated_by);
create index if not exists popups_removed_by_idx on public.popups (removed_by);
-- 사진: 원본(orig_path)은 드라이브로 옮긴 뒤 보관함에서 지우고, 화면은 줄인 사본(path)만 씀
create table if not exists public.popup_photos (
  id uuid primary key,
  popup_id uuid not null references public.popups (id) on delete cascade,
  name text not null,
  path text not null unique,
  mime text not null,
  orig_path text unique,
  drive_file_id text,
  claimed_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists popup_photos_popup_idx on public.popup_photos (popup_id);
create index if not exists popup_photos_created_by_idx on public.popup_photos (created_by);
create index if not exists popup_photos_wait on public.popup_photos (created_at) where drive_file_id is null and orig_path is not null;
alter table public.popups enable row level security;
alter table public.popup_photos enable row level security;
revoke all on table public.popups, public.popup_photos from anon, authenticated;
grant select on table public.popups, public.popup_photos to authenticated;
grant all on table public.popups, public.popup_photos to service_role;
do $$ begin if not exists (select 1 from pg_policies where schemaname = 'public' and policyname = 'popups_read') then
  create policy popups_read on public.popups for select to authenticated using ((select public.is_active_member()));
end if; end $$;
do $$ begin if not exists (select 1 from pg_policies where schemaname = 'public' and policyname = 'popup_photos_read') then
  create policy popup_photos_read on public.popup_photos for select to authenticated using ((select public.is_active_member()));
end if; end $$;

-- 저장: 그사이 남이 고쳤으면 거절
create or replace function public.popup_save(p_id uuid, p_revision integer, p_doc jsonb, p_starts date, p_ends date)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); r public.popups;
begin
  if not private.review_person(v_me) then raise exception '고칠 수 없는 계정입니다.' using errcode = '42501'; end if;
  if p_revision = 0 then
    insert into public.popups (id, doc, starts, ends, created_by, updated_by) values (p_id, p_doc, p_starts, p_ends, v_me, v_me) on conflict (id) do nothing;
    if not found then raise exception '그사이 다른 사람이 고쳤습니다. 새로 불러온 뒤 이어서 고쳐 주세요.' using errcode = '40001'; end if;
    return 1;
  end if;
  select * into r from public.popups where id = p_id and removed_at is null for update;
  if not found then raise exception '지운 팝업입니다.' using errcode = '22023'; end if;
  if r.revision <> p_revision then raise exception '그사이 다른 사람이 고쳤습니다. 새로 불러온 뒤 이어서 고쳐 주세요.' using errcode = '40001'; end if;
  update public.popups set doc = p_doc, starts = p_starts, ends = p_ends, revision = revision + 1, updated_by = v_me, updated_at = now() where id = p_id;
  return p_revision + 1;
end $$;

-- 검수함에 올린 뒤 이어 둠: 본인이 올린 항목이거나 이미 이어진 항목, 검수 대기일 때만.
--  아이템은 앞의 묶음을 다 올렸으면 다음 묶음을 새로 이을 수 있음
create or replace function public.popup_sent(p_id uuid, p_part text, p_review uuid, p_doc jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); t public.popups; r public.content_reviews; v_old uuid;
begin
  if not private.review_person(v_me) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  if p_part is null or p_part not in ('home', 'item') or p_doc is null or jsonb_typeof(p_doc) <> 'object' then raise exception '보낼 글이 없습니다.' using errcode = '22023'; end if;
  select * into t from public.popups where id = p_id and removed_at is null for update;
  if not found then raise exception '팝업을 찾지 못했습니다.' using errcode = '22023'; end if;
  v_old := case p_part when 'home' then t.home_review_id else t.item_review_id end;
  select * into r from public.content_reviews where id = p_review for share;
  if r.id is null or r.status <> '검수 대기' or r.kind <> '홈페이지'
     or p_review is not distinct from (case p_part when 'home' then t.item_review_id else t.home_review_id end)
     or not (v_old is not distinct from p_review
       or r.created_by = v_me and (v_old is null or exists (select 1 from public.content_reviews o where o.id = v_old and (o.status = '내림' or p_part = 'item' and o.status = '게시함')))) then
    raise exception '검수함과 잇지 못했습니다.' using errcode = '22023';
  end if;
  if p_part = 'home' then update public.popups set home_review_id = p_review, home_doc = p_doc where id = p_id;
  else update public.popups set item_review_id = p_review, item_doc = p_doc where id = p_id; end if;
end $$;

-- 이미지 사용 허가: 사람이 메일을 보낸 뒤 상태만 적음
create or replace function public.popup_permit(p_id uuid, p_permit text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.review_person((select auth.uid())) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  update public.popups set permit_at = case when permit is distinct from p_permit then now() else permit_at end, permit = p_permit, permit_note = left(btrim(coalesce(p_note, '')), 300)
   where id = p_id and removed_at is null;
  if not found then raise exception '팝업을 찾지 못했습니다.' using errcode = '22023'; end if;
end $$;

-- 홈페이지에 올린 주소: {번호: 주소}. 빈 주소는 그 번호를 뺌
create or replace function public.popup_posted(p_id uuid, p_links jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_put jsonb; v_drop text[];
begin
  if not private.review_person((select auth.uid())) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  if p_links is null or jsonb_typeof(p_links) <> 'object' then raise exception '주소를 확인해 주세요.' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_each_text(p_links) x where coalesce(btrim(x.value), '') <> '' and btrim(x.value) !~ '^https://(www\.)?thewklyn\.com/[^[:space:]]+$' or length(x.value) > 400) then raise exception '더위클리 홈페이지의 글 주소를 넣어 주세요.' using errcode = '22023'; end if;
  select coalesce(jsonb_object_agg(x.key, btrim(x.value)) filter (where coalesce(btrim(x.value), '') <> ''), '{}'::jsonb), coalesce(array_agg(x.key) filter (where coalesce(btrim(x.value), '') = ''), '{}')
    into v_put, v_drop from jsonb_each_text(p_links) x;
  update public.popups set links = (links || v_put) - v_drop where id = p_id and removed_at is null;
  if not found then raise exception '팝업을 찾지 못했습니다.' using errcode = '22023'; end if;
end $$;

create or replace function public.popup_photo_add(p_id uuid, p_popup uuid, p_name text, p_path text, p_orig text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_mime text;
begin
  if not private.review_person((select auth.uid())) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  if not exists (select 1 from public.popups where id = p_popup and removed_at is null) then raise exception '팝업을 찾지 못했습니다.' using errcode = '22023'; end if;
  if p_path <> p_popup || '/' || p_id || '.jpg' or p_orig !~ ('^' || p_popup || '/' || p_id || '-orig\.(jpg|png|webp)$')
     or (select count(*) from storage.objects o where o.bucket_id = 'studio-photos' and o.name in (p_path, p_orig)) <> 2 then
    raise exception '올린 사진을 찾지 못했습니다.' using errcode = '22023';
  end if;
  v_mime := case split_part(p_orig, '.', 2) when 'png' then 'image/png' when 'webp' then 'image/webp' else 'image/jpeg' end;
  insert into public.popup_photos (id, popup_id, name, path, mime, orig_path, created_by) values (p_id, p_popup, left(p_name, 200), p_path, v_mime, p_orig, (select auth.uid()));
end $$;
-- 드라이브로 옮길 원본 (review-sync 만). 5분 넘게 멈춘 것은 다시
create or replace function public.popup_photo_claim()
returns jsonb language sql security definer set search_path = '' as $$
  with c as (
    select f.id from public.popup_photos f where f.drive_file_id is null and f.orig_path is not null and (f.claimed_at is null or f.claimed_at < now() - interval '5 minutes')
     order by f.created_at limit 20 for update skip locked
  ), u as (update public.popup_photos f set claimed_at = now() from c where f.id = c.id returning f.*)
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'item_id', u.popup_id, 'name', u.name, 'mime', u.mime, 'path', u.orig_path, 'title', coalesce(nullif(btrim(p.doc ->> 'title'), ''), '팝업'), 'folder', p.drive_folder_id, 'created_at', p.created_at) order by u.created_at), '[]'::jsonb)
    from u join public.popups p on p.id = u.popup_id
$$;
revoke all on function public.popup_save(uuid, integer, jsonb, date, date), public.popup_sent(uuid, text, uuid, jsonb), public.popup_permit(uuid, text, text), public.popup_posted(uuid, jsonb), public.popup_photo_add(uuid, uuid, text, text, text) from public, anon;
grant execute on function public.popup_save(uuid, integer, jsonb, date, date), public.popup_sent(uuid, text, uuid, jsonb), public.popup_permit(uuid, text, text), public.popup_posted(uuid, jsonb), public.popup_photo_add(uuid, uuid, text, text, text) to authenticated;
revoke all on function public.popup_photo_claim() from public, anon, authenticated;
grant execute on function public.popup_photo_claim() to service_role;

-- ── 드랍과 되살리기에 팝업을 더함 (앞의 것은 20261225234500 과 같음 · 저절로 지우지 않음)
create or replace function public.content_trash_put(p_kind text, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_admin boolean := (select public.is_admin());
  j public.video_edit_jobs; g public.growth_items; s public.studio_items; r public.content_reviews; a public.content_ads; t public.studio_templates; n public.trend_articles; u public.popups;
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
  elsif p_kind = 'trend' then
    select * into n from public.trend_articles where id = p_id and removed_at is null for update;
    if not found then raise exception '이미 지웠거나 없는 자료입니다.' using errcode = '22023'; end if;
    if not v_admin and n.created_by is distinct from v_me then raise exception '만든 사람과 관리자만 지울 수 있습니다.' using errcode = '42501'; end if;
    if exists (select 1 from public.content_reviews c where c.id = n.home_review_id and c.status <> '내림') then raise exception '검수에 올린 글입니다. 검수 항목을 먼저 드랍해 주세요.' using errcode = '22023'; end if;
    update public.trend_articles set removed_at = now(), removed_by = v_me where id = p_id;
  elsif p_kind = 'popup' then
    select * into u from public.popups where id = p_id and removed_at is null for update;
    if not found then raise exception '이미 지웠거나 없는 자료입니다.' using errcode = '22023'; end if;
    if not v_admin and u.created_by is distinct from v_me then raise exception '만든 사람과 관리자만 지울 수 있습니다.' using errcode = '42501'; end if;
    if u.links <> '{}'::jsonb then raise exception '홈페이지에 올린 팝업은 기록으로 남겨 지울 수 없습니다.' using errcode = '22023'; end if;
    if exists (select 1 from public.content_reviews c where c.id in (u.home_review_id, u.item_review_id) and c.status <> '내림') then raise exception '검수에 올린 팝업입니다. 검수 항목을 먼저 드랍해 주세요.' using errcode = '22023'; end if;
    update public.popups set removed_at = now(), removed_by = v_me where id = p_id;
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
  elsif p_kind = 'trend' then
    update public.trend_articles set removed_at = null, removed_by = null where id = p_id and removed_at is not null and (v_admin or created_by = v_me);
  elsif p_kind = 'popup' then
    update public.popups set removed_at = null, removed_by = null where id = p_id and removed_at is not null and (v_admin or created_by = v_me);
  else raise exception '자료 종류를 확인해 주세요.' using errcode = '22023';
  end if;
  if not found then raise exception '이미 되돌렸거나, 만든 사람과 관리자만 되돌릴 수 있는 자료입니다.' using errcode = '42501'; end if;
end $$;

create or replace function public.content_drop_list()
returns table (kind text, id uuid, title text, removed_at timestamptz, removed_by uuid, can boolean, drop_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with me as (select (select auth.uid()) as uid, (select public.is_admin()) as admin), t as (
    select * from private.content_drops()
    union all select 'ad', a.id, r.title, coalesce(a.removed_at, a.updated_at), a.removed_by, a.created_by, null from public.content_ads a join public.content_reviews r on r.id = a.review_id where a.status = '내림'
    union all select 'template', p.id, p.name, p.removed_at, p.removed_by, p.created_by, null from public.studio_templates p where p.removed_at is not null
    union all select 'trend', n.id, coalesce(nullif(btrim(n.doc ->> 'title'), ''), '제목 없음'), n.removed_at, n.removed_by, n.created_by, null from public.trend_articles n where n.removed_at is not null
    union all select 'popup', u.id, coalesce(nullif(btrim(u.doc ->> 'title'), ''), '이름 없는 팝업'), u.removed_at, u.removed_by, u.created_by, null from public.popups u where u.removed_at is not null
  )
  select t.kind, t.id, t.title, t.removed_at, t.removed_by, (me.admin or t.owner is not distinct from me.uid) and coalesce(t.drop_at > now(), true), t.drop_at
    from t, me where private.review_person(me.uid) order by t.removed_at desc limit 300
$$;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-popup-home', '제작실', 'PC', '관리자', '승인한 팝업 스케줄 글을 홈페이지에 붙여 넣으면 모양이 그대로인지',
   E'배포 탭에서 승인한 팝업 스케줄을 엽니다.\n''본문 복사''를 누르고 홈페이지 팝업 스케줄의 글쓰기 칸에 붙여 넣습니다.\n대표 사진을 넣고 ''비밀글''로 저장해 화면을 봅니다.',
   '지금 올라가 있는 팝업 스케줄 글과 같은 모양으로 보입니다.', '/review?s=post', '2026-12-25', 1254),
  ('studio-popup-photo', '제작실', 'PC', '누구나', '팝업 아이템에 넣은 사진 원본이 드라이브로 옮겨지는지',
   E'제작 아래쪽 ''다른 매체''의 팝업 아이템에서 팝업을 열고 ''사진 넣기''로 사진을 넣습니다.\n10분쯤 뒤 구글 드라이브의 ''콘텐츠 검수함 (인트라넷)'' 안 제작실 사진 폴더를 엽니다.',
   '팝업 이름 폴더에 원본 사진이 들어 있습니다.', '/review?m=item', '2026-12-25', 1256)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';

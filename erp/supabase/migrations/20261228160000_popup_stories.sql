-- 콘텐츠 제작실 › 제작 › 팝업 기사 (2026-12-28 대표 '팝업 스케줄에 만들고 별도의 기사형식으로 만들어' · '홧이나 하우 시리즈들을 팝업스케줄에 넣어' · '루트도 있어' · '스팟도있고')
--  · 다른 매체가 옮겨 쓰기 쉽게 숫자마다 기준일과 출처를 둠 (대표 '기사는 다른 매체에 인용되기 쉽게 만들어')
--  · 올린 영상과 캐러셀의 주소를 홈페이지 글 번호와 이어 줌 (대표 '모든 콘텐츠에 인스타와 유튜브 틱톡을 홈페이지와 연결해')
--  - 홈페이지에 옮길 글은 검수에 보낸 그때의 글(home_doc)만 씀. 팝업 이름과 기사 글은 공개 저장소에 적지 말 것
create table if not exists public.popup_stories (
  id uuid primary key,
  doc jsonb not null check (jsonb_typeof(doc) = 'object' and pg_column_size(doc) < 200000),
  publish_on date,
  revision integer not null default 1,
  home_review_id uuid unique references public.content_reviews (id) on delete set null,
  home_doc jsonb,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  removed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz
);
create index if not exists popup_stories_open on public.popup_stories (updated_at desc) where removed_at is null;
create index if not exists popup_stories_created_by_idx on public.popup_stories (created_by);
create index if not exists popup_stories_updated_by_idx on public.popup_stories (updated_by);
create index if not exists popup_stories_removed_by_idx on public.popup_stories (removed_by);
alter table public.popup_stories enable row level security;
revoke all on table public.popup_stories from anon, authenticated;
grant select on table public.popup_stories to authenticated;
grant all on table public.popup_stories to service_role;
drop policy if exists popup_stories_read on public.popup_stories;
create policy popup_stories_read on public.popup_stories for select to authenticated using ((select public.is_active_member()));

-- 저장: 그사이 남이 고쳤으면 거절
create or replace function public.popup_story_save(p_id uuid, p_revision integer, p_publish_on date, p_doc jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); r public.popup_stories;
begin
  if not private.review_person(v_me) then raise exception '고칠 수 없는 계정입니다.' using errcode = '42501'; end if;
  if p_revision = 0 then
    insert into public.popup_stories (id, doc, publish_on, created_by, updated_by) values (p_id, p_doc, p_publish_on, v_me, v_me) on conflict (id) do nothing;
    if not found then raise exception '그사이 다른 사람이 고쳤습니다. 새로 불러온 뒤 이어서 고쳐 주세요.' using errcode = '40001'; end if;
    return 1;
  end if;
  select * into r from public.popup_stories where id = p_id and removed_at is null for update;
  if not found then raise exception '지운 글입니다.' using errcode = '22023'; end if;
  if r.revision <> p_revision then raise exception '그사이 다른 사람이 고쳤습니다. 새로 불러온 뒤 이어서 고쳐 주세요.' using errcode = '40001'; end if;
  update public.popup_stories set doc = p_doc, publish_on = p_publish_on, revision = revision + 1, updated_by = v_me, updated_at = now() where id = p_id;
  return p_revision + 1;
end $$;

-- 검수함에 올린 뒤 이어 둠: 본인이 올린 항목이거나 이미 이어진 항목, 검수 대기일 때만
create or replace function public.popup_story_sent(p_id uuid, p_review uuid, p_doc jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); t public.popup_stories; r public.content_reviews;
begin
  if not private.review_person(v_me) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  if p_doc is null or jsonb_typeof(p_doc) <> 'object' then raise exception '기사 글이 없습니다.' using errcode = '22023'; end if;
  select * into t from public.popup_stories where id = p_id and removed_at is null for update;
  if not found then raise exception '기사를 찾지 못했습니다.' using errcode = '22023'; end if;
  select * into r from public.content_reviews where id = p_review for share;
  if r.id is null or r.status <> '검수 대기' or r.kind <> '홈페이지'
     or not (t.home_review_id is not distinct from p_review
       or r.created_by = v_me and (t.home_review_id is null or exists (select 1 from public.content_reviews o where o.id = t.home_review_id and o.status = '내림'))) then
    raise exception '검수함과 잇지 못했습니다.' using errcode = '22023';
  end if;
  update public.popup_stories set home_review_id = p_review, home_doc = p_doc where id = p_id;
end $$;
revoke all on function public.popup_story_save(uuid, integer, date, jsonb), public.popup_story_sent(uuid, uuid, jsonb) from public, anon;
grant execute on function public.popup_story_save(uuid, integer, date, jsonb), public.popup_story_sent(uuid, uuid, jsonb) to authenticated;

alter table public.home_posts drop constraint if exists home_posts_source_check;
alter table public.home_posts add constraint home_posts_source_check check (source in ('popup', 'item', 'trend', 'interview', 'draft', 'story'));

-- ── 홈페이지 글 번호 ↔ 올린 영상과 캐러셀
-- 저절로 이어지지 않는 것만 여기 적음: 어느 게시물(review_id)인지, 또는 제작실 밖에서 올린 주소
create table if not exists public.home_channels (
  id uuid primary key default gen_random_uuid(),
  idx bigint not null check (idx > 0),
  review_id uuid references public.content_reviews (id) on delete cascade,
  instagram text check (instagram ~ '^https://(www\.)?instagram\.com/[^[:space:]"<>]+$'),
  youtube text check (youtube ~ '^https://((www\.)?youtube\.com|youtu\.be)/[^[:space:]"<>]+$'),
  tiktok text check (tiktok ~ '^https://(www\.)?tiktok\.com/[^[:space:]"<>]+$'),
  by_id uuid references public.profiles (id) on delete set null,
  at timestamptz not null default now(),
  check (review_id is not null or instagram is not null or youtube is not null or tiktok is not null)
);
create unique index if not exists home_channels_one on public.home_channels (idx, review_id) where review_id is not null;
create unique index if not exists home_channels_urls on public.home_channels (idx) where review_id is null;
create index if not exists home_channels_review_idx on public.home_channels (review_id);
create index if not exists home_channels_by_idx on public.home_channels (by_id);
alter table public.home_channels enable row level security;
revoke all on table public.home_channels from anon, authenticated;
grant select on table public.home_channels to authenticated;
grant all on table public.home_channels to service_role;
drop policy if exists home_channels_read on public.home_channels;
create policy home_channels_read on public.home_channels for select to authenticated using ((select public.is_active_member()));

create or replace function private.home_idx(p_url text) returns bigint language sql immutable set search_path = '' as $$
  select case when p_url ~ '^https://((www\.)?thewklyn\.com|wkly\.imweb\.me)/' then substring(p_url from '[?&]idx=([0-9]{1,15})')::bigint end
$$;
-- 어느 글에 어느 게시물이 이어지는지. 트렌드 원고와 캐러셀, 인터뷰 글과 캐러셀, 하우투가 쓴 팝업 아이템, 기사에 고른 영상은 저절로
create or replace function private.home_channel_pairs()
returns table (idx bigint, review_id uuid) language sql stable security definer set search_path = '' as $$
  with own as (
    select h.imweb_idx as idx, h.review_id from public.home_posts h where h.status = '올림' and h.imweb_idx is not null
    union select private.home_idx(r.posted_url), r.id from public.content_reviews r where r.status = '게시함'
    union select private.home_idx(p.url), p.review_id from public.content_posts p where p.media = 'homepage'
  )
  select x.idx, x.review_id from (
    select o.idx, o.review_id from own o
    union select o.idx, s.review_id from own o join public.trend_articles t on t.home_review_id = o.review_id join public.studio_items s on s.id = t.studio_id
    union select o.idx, a.feed_review_id from own o join public.interview_articles a on a.home_review_id = o.review_id
    union select o.idx, v.value::uuid from own o join public.popup_stories y on y.home_review_id = o.review_id
      cross join lateral jsonb_array_elements_text(case when jsonb_typeof(y.home_doc -> 'reels') = 'array' then y.home_doc -> 'reels' else '[]'::jsonb end) v
      where v.value ~ '^[0-9a-f-]{36}$'
    union select u.n::bigint, a.review_id from public.auto_slots a cross join lateral unnest(a.used) u(n) where a.line = 'howto' and u.n ~ '^[0-9]{6,15}$'
    union select c.idx, c.review_id from public.home_channels c where c.review_id is not null
  ) x where x.idx is not null and x.review_id is not null
$$;
-- 공개된 주소만. 틱톡은 더위클리 계정에 올린 것만 (다른 계정으로 이어도 되는지 대표가 정하기 전까지)
create or replace function private.home_channel_urls()
returns table (review_id uuid, media text, url text, at timestamptz) language sql stable security definer set search_path = '' as $$
  select x.review_id, x.media, x.url, x.at from (
    select p.review_id, p.service as media, p.url, p.updated_at as at from public.reel_posts p where p.status = '올림'
    union all select p.review_id, p.media, p.url, p.posted_at from public.content_posts p
    union all select r.id, 'instagram', r.posted_url, r.posted_at from public.content_reviews r where r.status = '게시함' and r.posted_url ~ '^https://(www\.)?instagram\.com/'
  ) x join public.content_reviews r on r.id = x.review_id and r.status = '게시함' and r.removed_at is null
  where x.url ~ '^https://[^[:space:]"<>]+$' and (x.media in ('instagram', 'youtube') or x.media = 'tiktok' and x.url ~* 'tiktok\.com/@theweekly_magazine/')
$$;
-- 홈페이지가 가져가는 것: 공개된 게시물 주소와, 이미 올라간 기사의 목록뿐
create or replace function public.home_channel_feed()
returns jsonb language sql stable security definer set search_path = '' as $$
  with got as (
    select distinct on (p.idx, u.media) p.idx, u.media, u.url from private.home_channel_pairs() p join private.home_channel_urls() u on u.review_id = p.review_id order by p.idx, u.media, u.at desc
  ), hand as (
    select c.idx, m.media, m.url from public.home_channels c cross join lateral (values ('instagram', c.instagram), ('youtube', c.youtube), ('tiktok', c.tiktok)) m(media, url) where m.url is not null
  ), every as (
    select coalesce(h.idx, g.idx) as idx, coalesce(h.media, g.media) as media, coalesce(h.url, g.url) as url from hand h full join got g on g.idx = h.idx and g.media = h.media
  )
  select jsonb_build_object(
    'links', (select coalesce(jsonb_object_agg(e.idx, e.o), '{}') from (select idx, jsonb_object_agg(media, url) as o from every group by idx) e),
    'stories', (select coalesce(jsonb_agg(jsonb_build_object('idx', h.imweb_idx, 'title', h.title, 'image', h.image_url, 'posted', h.posted_at, 'edited', y.updated_at,
        'series', y.home_doc ->> 'series', 'region', y.home_doc ->> 'region', 'lead', y.home_doc ->> 'lead', 'key', y.home_doc -> 'key', 'photo_by', y.home_doc ->> 'photoBy') order by h.posted_at desc), '[]')
      from public.home_posts h join public.popup_stories y on y.home_review_id = h.review_id where h.source = 'story' and h.status = '올림' and h.imweb_idx is not null))
$$;

-- 화면: 아직 어느 홈페이지 글과도 이어지지 않은 게시물 (최근 60일)
create or replace function public.home_channel_open()
returns table (review_id uuid, title text, kind text, posted_at timestamptz, urls jsonb) language sql stable security definer set search_path = '' as $$
  select r.id, r.title, r.kind, r.posted_at, jsonb_object_agg(u.media, u.url)
    from public.content_reviews r join private.home_channel_urls() u on u.review_id = r.id
   where (select public.is_active_member()) and r.posted_at > now() - interval '60 days'
     and not exists (select 1 from private.home_channel_pairs() p where p.review_id = r.id)
     and not exists (select 1 from public.home_channels c where c.review_id is null and exists (select 1 from private.home_channel_urls() v where v.review_id = r.id and v.url in (c.instagram, c.youtube, c.tiktok)))
   group by r.id order by r.posted_at desc limit 60
$$;
create or replace function public.home_channel_link(p_review uuid, p_url text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); v_idx bigint := private.home_idx(btrim(p_url));
begin
  if not private.review_person(v_me) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  if v_idx is null then raise exception '홈페이지 글 주소를 붙여 넣어 주세요. 주소에 idx=번호가 있어야 합니다.' using errcode = '22023'; end if;
  if not exists (select 1 from private.home_channel_urls() u where u.review_id = p_review) then raise exception '배포한 게시물을 찾지 못했습니다.' using errcode = '22023'; end if;
  insert into public.home_channels (idx, review_id, by_id) values (v_idx, p_review, v_me) on conflict (idx, review_id) where review_id is not null do nothing;
  return v_idx;
end $$;
revoke all on function private.home_idx(text), private.home_channel_pairs(), private.home_channel_urls() from public, anon, authenticated;
revoke all on function public.home_channel_feed(), public.home_channel_open(), public.home_channel_link(uuid, text) from public, anon, authenticated;
grant execute on function public.home_channel_feed() to anon, authenticated;
grant execute on function public.home_channel_open(), public.home_channel_link(uuid, text) to authenticated;

-- ── 드랍과 되살리기에 팝업 기사를 더함 (앞의 것은 20261226020000 과 같음 · 저절로 지우지 않음)
create or replace function public.content_trash_put(p_kind text, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_admin boolean := (select public.is_admin());
  j public.video_edit_jobs; g public.growth_items; s public.studio_items; r public.content_reviews; a public.content_ads; t public.studio_templates; n public.trend_articles; u public.popups; y public.popup_stories;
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
  elsif p_kind = 'story' then
    select * into y from public.popup_stories where id = p_id and removed_at is null for update;
    if not found then raise exception '이미 지웠거나 없는 자료입니다.' using errcode = '22023'; end if;
    if not v_admin and y.created_by is distinct from v_me then raise exception '만든 사람과 관리자만 지울 수 있습니다.' using errcode = '42501'; end if;
    if exists (select 1 from public.content_reviews c where c.id = y.home_review_id and c.status <> '내림') then raise exception '검수에 올린 글입니다. 검수 항목을 먼저 드랍해 주세요.' using errcode = '22023'; end if;
    update public.popup_stories set removed_at = now(), removed_by = v_me where id = p_id;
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
  elsif p_kind = 'story' then
    update public.popup_stories set removed_at = null, removed_by = null where id = p_id and removed_at is not null and (v_admin or created_by = v_me);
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
    union all select 'story', y.id, coalesce(nullif(btrim(y.doc ->> 'title'), ''), '제목 없음'), y.removed_at, y.removed_by, y.created_by, null from public.popup_stories y where y.removed_at is not null
  )
  select t.kind, t.id, t.title, t.removed_at, t.removed_by, (me.admin or t.owner is not distinct from me.uid) and coalesce(t.drop_at > now(), true), t.drop_at
    from t, me where private.review_person(me.uid) order by t.removed_at desc limit 300
$$;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-story-home', '제작실', 'PC', '관리자', '승인한 팝업 기사가 홈페이지 팝업 스케줄에 기사 모양으로 올라가는지',
   E'제작 › 팝업 기사에서 한 편을 씁니다.\n홈페이지 › 올릴 글에서 ''확인하고 배포''를 누릅니다.\n10분쯤 뒤 ''글 열기''로 홈페이지 글을 봅니다.',
   '핵심 정보, 사진, 출처가 기사 모양으로 보이고 인스타그램 · 유튜브 단추가 맞는 영상으로 이어집니다.', '/review?m=article', '2026-12-28', 1262)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';

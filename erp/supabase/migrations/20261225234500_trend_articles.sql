-- 콘텐츠 제작실 › 제작 › 트렌드 나우 (2026-12-25 대표 '지금 우리가 만들고 있는 모든 컨텐츠는 인트라넷에서 제작하는 거야')
--  원고 한 편(doc)에서 홈페이지 글과 인스타그램 캐러셀이 함께 나옴. 캐러셀은 studio_items 그대로 쓰고 여기서는 번호만 이어 둠
--  - 홈페이지에 옮길 글은 검수에 보낸 그때의 글(home_doc)만 씀. 보낸 뒤 고친 글이 승인 없이 나가지 않게
--  - 저절로 올리기 · 예약 제작 없음. 원고 제목과 글은 공개 저장소에 적지 말 것
create table if not exists public.trend_articles (
  id uuid primary key,
  doc jsonb not null check (jsonb_typeof(doc) = 'object' and pg_column_size(doc) < 200000),
  publish_on date,
  revision integer not null default 1,
  studio_id uuid unique references public.studio_items (id) on delete set null,
  home_review_id uuid unique references public.content_reviews (id) on delete set null,
  home_doc jsonb,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  removed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz
);
create index if not exists trend_articles_open on public.trend_articles (updated_at desc) where removed_at is null;
create index if not exists trend_articles_created_by_idx on public.trend_articles (created_by);
create index if not exists trend_articles_updated_by_idx on public.trend_articles (updated_by);
create index if not exists trend_articles_removed_by_idx on public.trend_articles (removed_by);
alter table public.trend_articles enable row level security;
revoke all on table public.trend_articles from anon, authenticated;
grant select on table public.trend_articles to authenticated;
grant all on table public.trend_articles to service_role;
drop policy if exists trend_articles_read on public.trend_articles;
create policy trend_articles_read on public.trend_articles for select to authenticated using ((select public.is_active_member()));

-- 저장: 그사이 남이 고쳤으면 거절
create or replace function public.trend_article_save(p_id uuid, p_revision integer, p_publish_on date, p_doc jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); r public.trend_articles;
begin
  if not private.review_person(v_me) then raise exception '고칠 수 없는 계정입니다.' using errcode = '42501'; end if;
  if p_revision = 0 then
    insert into public.trend_articles (id, doc, publish_on, created_by, updated_by) values (p_id, p_doc, p_publish_on, v_me, v_me) on conflict (id) do nothing;
    if not found then raise exception '그사이 다른 사람이 고쳤습니다. 새로 불러온 뒤 이어서 고쳐 주세요.' using errcode = '40001'; end if;
    return 1;
  end if;
  select * into r from public.trend_articles where id = p_id and removed_at is null for update;
  if not found then raise exception '지운 글입니다.' using errcode = '22023'; end if;
  if r.revision <> p_revision then raise exception '그사이 다른 사람이 고쳤습니다. 새로 불러온 뒤 이어서 고쳐 주세요.' using errcode = '40001'; end if;
  update public.trend_articles set doc = p_doc, publish_on = p_publish_on, revision = revision + 1, updated_by = v_me, updated_at = now() where id = p_id;
  return p_revision + 1;
end $$;

-- 만든 캐러셀을 이어 둠. 이미 이어진 캐러셀이 살아 있으면 바꾸지 않음(같은 글의 캐러셀이 둘 생기지 않게)
create or replace function public.trend_article_studio(p_id uuid, p_studio uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.review_person((select auth.uid())) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  update public.trend_articles t set studio_id = p_studio
   where t.id = p_id and t.removed_at is null
     and exists (select 1 from public.studio_items i where i.id = p_studio and i.series = 'trend' and i.removed_at is null)
     and (t.studio_id is null or t.studio_id = p_studio or not exists (select 1 from public.studio_items o where o.id = t.studio_id and o.removed_at is null));
  if not found then raise exception '이 글의 캐러셀이 이미 있습니다. 화면을 새로 고쳐 주세요.' using errcode = '22023'; end if;
end $$;

-- 홈페이지 글을 검수함에 올린 뒤 이어 둠: 본인이 올린 항목이거나 이미 이어진 항목, 검수 대기일 때만
create or replace function public.trend_article_sent(p_id uuid, p_review uuid, p_doc jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); t public.trend_articles; r public.content_reviews;
begin
  if not private.review_person(v_me) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  if p_doc is null or jsonb_typeof(p_doc) <> 'object' then raise exception '기사 글이 없습니다.' using errcode = '22023'; end if;
  select * into t from public.trend_articles where id = p_id and removed_at is null for update;
  if not found then raise exception '기사를 찾지 못했습니다.' using errcode = '22023'; end if;
  select * into r from public.content_reviews where id = p_review for share;
  if r.id is null or r.status <> '검수 대기' or r.kind <> '홈페이지'
     or not (t.home_review_id is not distinct from p_review
       or r.created_by = v_me and (t.home_review_id is null or exists (select 1 from public.content_reviews o where o.id = t.home_review_id and o.status = '내림'))) then
    raise exception '검수함과 잇지 못했습니다.' using errcode = '22023';
  end if;
  update public.trend_articles set home_review_id = p_review, home_doc = p_doc where id = p_id;
end $$;
revoke all on function public.trend_article_save(uuid, integer, date, jsonb), public.trend_article_studio(uuid, uuid), public.trend_article_sent(uuid, uuid, jsonb) from public, anon;
grant execute on function public.trend_article_save(uuid, integer, date, jsonb), public.trend_article_studio(uuid, uuid), public.trend_article_sent(uuid, uuid, jsonb) to authenticated;

-- ── 드랍과 되살리기에 트렌드 글을 더함 (앞의 것은 20261225020000 과 같음 · 저절로 지우지 않음)
create or replace function public.content_trash_put(p_kind text, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_admin boolean := (select public.is_admin());
  j public.video_edit_jobs; g public.growth_items; s public.studio_items; r public.content_reviews; a public.content_ads; t public.studio_templates; n public.trend_articles;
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
  )
  select t.kind, t.id, t.title, t.removed_at, t.removed_by, (me.admin or t.owner is not distinct from me.uid) and coalesce(t.drop_at > now(), true), t.drop_at
    from t, me where private.review_person(me.uid) order by t.removed_at desc limit 300
$$;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-trend-home', '제작실', 'PC', '관리자', '승인한 트렌드 나우 글을 홈페이지 글에 붙여 넣으면 모양이 그대로인지',
   E'배포 탭에서 승인한 트렌드 나우 홈페이지 글을 엽니다.\n''본문 복사''를 누르고 홈페이지 관리자의 글쓰기 칸에 붙여 넣습니다.\n''[사진 넣기]'' 자리에 받은 사진 세 장을 넣고 그 글자는 지웁니다.\n''비밀글''로 저장해 화면을 봅니다.',
   '지금 올라가 있는 트렌드 글과 같은 표와 제목 모양으로 보입니다.', '/review?s=post', '2026-12-25', 1252)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';

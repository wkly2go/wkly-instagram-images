-- 콘텐츠 제작실 (2026-12-22 대표 '편집실을 인트라넷에 만드는걸로 해' · '컨텐츠 제작실에서 광고 집행까지 가능하도록 만들어')
-- 한 메뉴에서 제작 → 검수 → 게시 → 광고. 검수 · 게시는 20261222160000_content_reviews 그대로, 여기는 앞(제작)과 뒤(광고)만 더함.
--  - 제작: 글 · 사진 자리(doc)를 저장하고 그림은 화면이 그림. 여럿이 고치므로 저장 번호(revision)가 다르면 거절(남의 것을 덮지 않음).
--  - 사진: 보관함 studio-photos 에는 줄인 작업 사본 · 원본은 review-sync 가 드라이브로 옮긴 뒤 보관함에서 지움.
--  - 광고: 팀원이 준비 · 승인 요청, 만들기는 관리자, 켜기는 대표가 총액 · 기간을 보고 최종 승인할 때만, 끄기는 팀원 누구나(서버 함수 ad-autopilot · 메타에는 늘 '멈춤'으로 먼저 만듦). 예약 · 자동 제작 없음.

create table if not exists public.studio_items (
  id uuid primary key,
  series text not null check (series in ('interview', 'tour', 'brand', 'items', 'venue', 'trend')),
  title text not null check (char_length(title) between 1 and 80),
  week date not null,
  doc jsonb not null check (jsonb_typeof(doc) = 'object' and pg_column_size(doc) < 200000),
  revision integer not null default 1,
  review_id uuid unique references public.content_reviews (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz
);
create index if not exists studio_items_week_idx on public.studio_items (week desc) where removed_at is null;
create index if not exists studio_items_created_by_idx on public.studio_items (created_by);
create index if not exists studio_items_updated_by_idx on public.studio_items (updated_by);

create table if not exists public.studio_photos (
  id uuid primary key,
  item_id uuid not null references public.studio_items (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  path text not null unique,
  orig_path text unique,
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  drive_file_id text,
  claimed_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists studio_photos_item_idx on public.studio_photos (item_id);
create index if not exists studio_photos_created_by_idx on public.studio_photos (created_by);
create index if not exists studio_photos_push_idx on public.studio_photos (created_at) where drive_file_id is null;
alter table public.studio_items add column if not exists drive_folder_id text;

create table if not exists public.content_ads (
  id uuid primary key,
  review_id uuid not null references public.content_reviews (id) on delete restrict,
  source text not null default '새 광고' check (source in ('새 광고', '게시물')),
  goal text not null default '트래픽' check (goal in ('트래픽', '인지도')),
  landing_url text not null default '' check (char_length(landing_url) <= 500),
  headline text not null default '' check (char_length(headline) <= 40),
  body text not null default '' check (char_length(body) <= 1000),
  cta text not null default '더 알아보기' check (cta in ('더 알아보기', '문의하기', '예약하기', '신청하기', '구매하기')),
  area text not null default '전국' check (area in ('전국', '서울', '성수', '홍대', '여의도')),
  gender text not null default '모두' check (gender in ('모두', '여성', '남성')),
  age_min integer not null default 20 check (age_min between 18 and 65),
  age_max integer not null default 65 check (age_max between 18 and 65),
  start_date date,
  end_date date,
  daily_budget integer check (daily_budget is null or daily_budget between 1000 and 10000000),
  status text not null default '준비' check (status in ('준비', '승인 요청', '만드는 중', '멈춤', '켜짐', '실패', '내림')),
  note text not null default '' check (char_length(note) <= 500),
  error text,
  meta_campaign_id text,
  meta_adset_id text,
  meta_creative_id text,
  meta_ad_id text,
  meta_video_id text,
  stats jsonb,
  stats_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  launched_by uuid references public.profiles (id) on delete set null,
  launched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (age_min <= age_max),
  check (start_date is null or end_date is null or start_date <= end_date)
);
create index if not exists content_ads_review_idx on public.content_ads (review_id);
create index if not exists content_ads_updated_idx on public.content_ads (updated_at desc);
create index if not exists content_ads_created_by_idx on public.content_ads (created_by);
create index if not exists content_ads_approved_by_idx on public.content_ads (approved_by);
create index if not exists content_ads_launched_by_idx on public.content_ads (launched_by);

alter table public.studio_items enable row level security;
alter table public.studio_photos enable row level security;
alter table public.content_ads enable row level security;
revoke all on table public.studio_items, public.studio_photos, public.content_ads from anon, authenticated;
grant select on table public.studio_items, public.studio_photos, public.content_ads to authenticated;
grant all on table public.studio_items, public.studio_photos, public.content_ads to service_role;
drop policy if exists studio_items_read on public.studio_items;
create policy studio_items_read on public.studio_items for select to authenticated using ((select public.is_active_member()));
drop policy if exists studio_photos_read on public.studio_photos;
create policy studio_photos_read on public.studio_photos for select to authenticated using ((select public.is_active_member()));
drop policy if exists content_ads_read on public.content_ads;
create policy content_ads_read on public.content_ads for select to authenticated using ((select public.is_active_member()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('studio-photos', 'studio-photos', false, 41943040, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
drop policy if exists studio_photos_obj_read on storage.objects;
create policy studio_photos_obj_read on storage.objects for select to authenticated
  using (bucket_id = 'studio-photos' and (select public.is_active_member()));
drop policy if exists studio_photos_obj_insert on storage.objects;
create policy studio_photos_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'studio-photos' and (select public.is_active_member())
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}(-orig)?\.(jpg|png|webp)$');

-- ── 제작
-- 저장: p_revision 0 = 새로 만들기 · 그 밖에는 화면이 열 때 받은 번호(다르면 그사이 다른 사람이 고친 것)
create or replace function public.studio_item_save(p_id uuid, p_revision integer, p_series text, p_title text, p_week date, p_doc jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); r public.studio_items; v_title text := left(btrim(coalesce(p_title, '')), 80);
begin
  if not private.review_person(v_me) then raise exception '고칠 수 없는 계정입니다.' using errcode = '42501'; end if;
  if v_title = '' then raise exception '제목을 적어 주세요.' using errcode = '22023'; end if;
  if p_revision = 0 then
    insert into public.studio_items (id, series, title, week, doc, created_by, updated_by) values (p_id, p_series, v_title, p_week, p_doc, v_me, v_me);
    return 1;
  end if;
  select * into r from public.studio_items where id = p_id and removed_at is null for update;
  if not found then raise exception '지운 콘텐츠입니다.' using errcode = '22023'; end if;
  if r.revision <> p_revision then raise exception '그사이 다른 사람이 고쳤습니다. 새로 불러온 뒤 이어서 고쳐 주세요.' using errcode = '40001'; end if;
  update public.studio_items set title = v_title, week = p_week, doc = p_doc, revision = revision + 1, updated_by = v_me, updated_at = now() where id = p_id;
  return p_revision + 1;
end $$;

create or replace function public.studio_item_remove(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.review_person((select auth.uid())) then raise exception '지울 수 없는 계정입니다.' using errcode = '42501'; end if;
  update public.studio_items set removed_at = now() where id = p_id and removed_at is null and (created_by = (select auth.uid()) or (select public.is_admin()));
  if not found then raise exception '만든 사람과 관리자만 지울 수 있습니다.' using errcode = '42501'; end if;
end $$;

-- 검수함에 올린 뒤 이어 두기 (방금 본인이 올린 검수 항목만 · 고친 버전은 이미 이어진 같은 항목)
create or replace function public.studio_item_sent(p_id uuid, p_review uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid());
begin
  if not private.review_person(v_me) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  update public.studio_items i set review_id = p_review
   where i.id = p_id and i.removed_at is null and (i.review_id = p_review
     or exists (select 1 from public.content_reviews r where r.id = p_review and r.created_by = v_me)
        and (i.review_id is null or exists (select 1 from public.content_reviews o where o.id = i.review_id and o.status = '내림')));
  if not found then raise exception '검수함과 잇지 못했습니다.' using errcode = '22023'; end if;
end $$;

create or replace function public.studio_photo_add(p_id uuid, p_item uuid, p_name text, p_path text, p_orig text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); v_mime text;
begin
  if not private.review_person(v_me) then raise exception '올릴 수 없는 계정입니다.' using errcode = '42501'; end if;
  if not exists (select 1 from public.studio_items where id = p_item and removed_at is null) then raise exception '콘텐츠를 찾지 못했습니다.' using errcode = '22023'; end if;
  select o.metadata ->> 'mimetype' into v_mime from storage.objects o where o.bucket_id = 'studio-photos' and o.name = p_orig;
  if v_mime is null or not exists (select 1 from storage.objects o where o.bucket_id = 'studio-photos' and o.name = p_path)
     or p_path not like p_item::text || '/' || p_id::text || '.%' or p_orig not like p_item::text || '/' || p_id::text || '-orig.%' then
    raise exception '사진이 올라가지 않았습니다. 다시 올려 주세요.' using errcode = '22023';
  end if;
  insert into public.studio_photos (id, item_id, name, path, orig_path, mime, created_by)
  values (p_id, p_item, left(coalesce(nullif(btrim(p_name), ''), '사진'), 200), p_path, p_orig, v_mime, v_me);
end $$;

-- ── 광고 준비
create or replace function public.content_ad_save(p_id uuid, p_review uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); a public.content_ads;
begin
  if not private.review_person(v_me) then raise exception '고칠 수 없는 계정입니다.' using errcode = '42501'; end if;
  select * into a from public.content_ads where id = p_id for update;
  if not found then
    if not exists (select 1 from public.content_reviews where id = p_review and status in ('승인', '게시함')) then
      raise exception '승인한 콘텐츠만 광고로 만들 수 있습니다.' using errcode = '22023';
    end if;
    insert into public.content_ads (id, review_id, created_by) values (p_id, p_review, v_me);
  elsif a.status not in ('준비', '승인 요청', '실패') or a.review_id <> p_review then
    raise exception '이미 메타에 만든 광고입니다. 복사해서 새로 준비해 주세요.' using errcode = '40001';
  end if;
  update public.content_ads set
    source = p ->> 'source', goal = p ->> 'goal', landing_url = btrim(p ->> 'landing_url'), headline = btrim(p ->> 'headline'), body = btrim(p ->> 'body'), cta = p ->> 'cta',
    area = p ->> 'area', gender = p ->> 'gender', age_min = (p ->> 'age_min')::integer, age_max = (p ->> 'age_max')::integer,
    start_date = (p ->> 'start_date')::date, end_date = (p ->> 'end_date')::date, daily_budget = (p ->> 'daily_budget')::integer,
    status = case when status = '실패' then '실패' else '준비' end, updated_at = now()
  where id = p_id;
end $$;

-- 승인 요청: 빠진 것이 있으면 거절. 알림 제목에 금액 없음
create or replace function public.content_ad_request(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); a public.content_ads; r public.content_reviews;
begin
  if not private.review_person(v_me) then raise exception '요청할 수 없는 계정입니다.' using errcode = '42501'; end if;
  select * into a from public.content_ads where id = p_id for update;
  if not found or a.status not in ('준비', '실패') then raise exception '지금은 승인을 요청할 수 없습니다. 화면을 새로 고쳐 주세요.' using errcode = '40001'; end if;
  select * into r from public.content_reviews where id = a.review_id;
  if r.status not in ('승인', '게시함') then raise exception '승인한 콘텐츠만 광고로 만들 수 있습니다.' using errcode = '22023'; end if;
  if a.daily_budget is null or a.end_date is null or a.start_date is null then raise exception '기간과 하루 예산을 정해 주세요.' using errcode = '22023'; end if;
  if a.end_date < (now() at time zone 'Asia/Seoul')::date then raise exception '끝나는 날이 이미 지났습니다.' using errcode = '22023'; end if;
  if a.landing_url !~ '^https://[^\s]+\.[^\s]+' then raise exception '눌렀을 때 열 주소를 https:// 로 적어 주세요.' using errcode = '22023'; end if;
  if a.source = '새 광고' and (a.headline = '' or a.body = '') then raise exception '광고 제목과 문구를 적어 주세요.' using errcode = '22023'; end if;
  if a.source = '게시물' and (r.posted_url is null or r.posted_url !~ '^https://(www\.)?instagram\.com/') then raise exception '게시 기록에 인스타그램 게시물 주소를 먼저 적어 주세요.' using errcode = '22023'; end if;
  update public.content_ads set status = '승인 요청', note = '', updated_at = now() where id = p_id;
  perform public.notify(p.id, '승인', '광고 승인 요청: ' || r.title, '기간과 예산을 확인하고 승인해 주세요.', '/review?s=ads&ad=' || p_id)
     from public.profiles p where p.active and not p.is_agent and p.role = 'admin' and p.id <> v_me;
end $$;

create or replace function public.content_ad_return(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.content_ads; v_title text;
begin
  if not (select public.is_admin()) then raise exception '관리자만 할 수 있습니다.' using errcode = '42501'; end if;
  if btrim(coalesce(p_note, '')) = '' then raise exception '고칠 점을 적어 주세요.' using errcode = '22023'; end if;
  update public.content_ads set status = '준비', note = left(btrim(p_note), 500), updated_at = now() where id = p_id and status = '승인 요청' returning * into a;
  if not found then raise exception '그사이 내용이 바뀌었습니다. 화면을 새로 고쳐 주세요.' using errcode = '40001'; end if;
  select title into v_title from public.content_reviews where id = a.review_id;
  if a.created_by is distinct from (select auth.uid()) and private.review_person(a.created_by) then
    perform public.notify(a.created_by, '승인', '광고 준비를 고쳐 주세요: ' || v_title, a.note, '/review?s=ads&ad=' || p_id);
  end if;
end $$;

create or replace function public.content_ad_remove(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.review_person((select auth.uid())) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  update public.content_ads set status = '내림', updated_at = now()
   where id = p_id and status in ('준비', '승인 요청', '실패', '멈춤') and (created_by = (select auth.uid()) or (select public.is_admin()));
  if not found then raise exception '켜진 광고는 먼저 끄고, 만든 사람이나 관리자가 내릴 수 있습니다.' using errcode = '42501'; end if;
end $$;

-- 서버가 만들기 직전에 잡음: 두 번 눌러도 한 번만. 승인한 콘텐츠 · 승인 요청 상태(또는 실패 뒤 다시)일 때만
create or replace function public.content_ad_claim(p_id uuid, p_admin uuid)
returns public.content_ads language plpgsql security definer set search_path = '' as $$
declare a public.content_ads;
begin
  update public.content_ads c set status = '만드는 중', approved_by = p_admin, approved_at = now(), error = null, updated_at = now()
    from public.content_reviews r
   where c.id = p_id and r.id = c.review_id and r.status in ('승인', '게시함')
     and (c.status in ('승인 요청', '실패') or c.status = '만드는 중' and c.updated_at < now() - interval '5 minutes')
  returning c.* into a;
  if not found then raise exception '승인 요청한 광고만 만들 수 있습니다. 화면을 새로 고쳐 주세요.' using errcode = '40001'; end if;
  return a;
end $$;

-- ── 드라이브로 보낼 사진 원본
create or replace function public.studio_photo_claim()
returns jsonb language sql security definer set search_path = '' as $$
  with c as (
    select f.id from public.studio_photos f where f.drive_file_id is null and f.orig_path is not null and (f.claimed_at is null or f.claimed_at < now() - interval '5 minutes')
     order by f.created_at limit 20 for update skip locked
  ), u as (update public.studio_photos f set claimed_at = now() from c where f.id = c.id returning f.*)
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'item_id', u.item_id, 'name', u.name, 'mime', u.mime, 'path', u.orig_path, 'title', i.title, 'folder', i.drive_folder_id, 'created_at', i.created_at) order by u.created_at), '[]'::jsonb)
    from u join public.studio_items i on i.id = u.item_id
$$;

revoke all on function public.studio_item_save(uuid, integer, text, text, date, jsonb), public.studio_item_remove(uuid), public.studio_item_sent(uuid, uuid), public.studio_photo_add(uuid, uuid, text, text, text),
  public.content_ad_save(uuid, uuid, jsonb), public.content_ad_request(uuid), public.content_ad_return(uuid, text), public.content_ad_remove(uuid) from public, anon;
grant execute on function public.studio_item_save(uuid, integer, text, text, date, jsonb), public.studio_item_remove(uuid), public.studio_item_sent(uuid, uuid), public.studio_photo_add(uuid, uuid, text, text, text),
  public.content_ad_save(uuid, uuid, jsonb), public.content_ad_request(uuid), public.content_ad_return(uuid, text), public.content_ad_remove(uuid) to authenticated;
revoke all on function public.content_ad_claim(uuid, uuid), public.studio_photo_claim() from public, anon, authenticated;
grant execute on function public.content_ad_claim(uuid, uuid), public.studio_photo_claim() to service_role;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-make', '제작실', 'PC', '누구나', '캐러셀을 만들어 검수에 보낼 수 있는지',
   E'마케팅 › ''콘텐츠 제작실''에서 시리즈 하나의 ''새로 만들기''를 누릅니다.\n글을 적고 사진을 올립니다.\n''검수 보내기''를 누릅니다.',
   '검수 탭에 완성된 그림과 게시 문구가 올라옵니다. 15분 안에 드라이브에도 원본 사진과 완성본이 저장됩니다.', '/review', '2026-12-22', 1220),
  ('studio-reel', '제작실', 'PC', '누구나', '크롬에서 릴스 영상이 만들어지는지',
   E'''팝업 아이템 8''을 만들어 글과 사진을 채웁니다.\n''릴스 만들기''를 누릅니다.\n받은 영상을 휴대폰 인스타그램에서 올리기 직전까지 열어 봅니다.',
   '19초 세로 영상이 끊기지 않고 나오고 인스타그램이 영상을 받아들입니다.', '/review', '2026-12-22', 1230),
  ('studio-ad', '제작실', 'PC', '관리자', '승인한 콘텐츠로 메타 광고가 만들어지는지',
   E'광고 탭에서 승인한 콘텐츠를 골라 기간과 하루 예산을 적고 승인을 요청합니다.\n''승인하고 만들기''를 누릅니다.\n''메타에서 미리 보기''로 모양을 확인합니다.\n집행할 광고일 때만 ''최종 승인하고 켜기''를 누르고 총액과 기간을 확인합니다.',
   '메타 광고 관리자에 멈춤 상태로 보이고, 켜기 전에는 광고비가 나가지 않습니다.', '/review?s=ads', '2026-12-22', 1240)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

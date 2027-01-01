-- 시리즈 편의 홈페이지 글을 그 편과 함께 확인하고 올리기 (2027-01-01 대표 'Sns에 배포하는 콘텐츠는 모두 홈페이지에 더 디테일하게 작성해서 올라가야 … 모든 콘텐츠는 한곳에서 제작헌다')
--  지금까지 저절로 쓴 시리즈 글(auto_drafts kind 'post')은 사람이 복사해 붙여 넣어야만 홈페이지에 올라갔음 → 검수 건과 이어 home_posts 줄에 서게 한다.
--  올리는 것은 여전히 검수자가 그 글을 보고 누른 것만 · 글을 쓰는 방법과 막는 조건(짧으면 '고칠 것')은 그대로.
alter table public.auto_drafts
  add column if not exists home_review_id uuid references public.content_reviews(id) on delete set null,
  add column if not exists home_doc jsonb;
create index if not exists auto_drafts_home_review on public.auto_drafts (home_review_id) where home_review_id is not null;
comment on column public.auto_drafts.home_doc is '승인한 그때의 글(사본). 홈페이지에는 이것만 올린다';

-- 본 글(같은 판) 그대로 검수 건과 잇기. 그사이 바뀌었으면 거절
create or replace function public.auto_draft_sent(p_id uuid, p_review uuid, p_revision int, p_doc jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); d public.auto_drafts; r public.content_reviews;
begin
  if not private.review_person(v_me) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  if p_doc is null or jsonb_typeof(p_doc) <> 'object' or btrim(coalesce(p_doc ->> 'title', '')) = '' or btrim(coalesce(p_doc ->> 'body', '')) = '' then
    raise exception '홈페이지 글이 없습니다.' using errcode = '22023'; end if;
  select * into d from public.auto_drafts where id = p_id and kind = 'post' for update;
  if not found then raise exception '홈페이지 글을 찾지 못했습니다.' using errcode = '22023'; end if;
  if d.revision is distinct from p_revision then raise exception '보는 동안 글이 바뀌었습니다. 다시 열어 확인해 주세요.' using errcode = '40001'; end if;
  if d.status not in ('확인 대기', '확인함') then raise exception '지금은 보낼 수 없는 글입니다.' using errcode = '22023'; end if;
  select * into r from public.content_reviews where id = p_review for share;
  if r.id is null or r.status <> '검수 대기' or r.kind <> '홈페이지'
     or not (d.home_review_id is not distinct from p_review
       or r.created_by = v_me and (d.home_review_id is null or exists (select 1 from public.content_reviews o where o.id = d.home_review_id and o.status in ('검수 대기', '내림')))) then
    raise exception '검수함과 잇지 못했습니다.' using errcode = '22023';
  end if;
  update public.auto_drafts set status = '확인함', home_review_id = p_review, home_doc = p_doc, updated_by = v_me, updated_at = now() where id = p_id;
end $$;
revoke all on function public.auto_draft_sent(uuid, uuid, int, jsonb) from public, anon;
grant execute on function public.auto_draft_sent(uuid, uuid, int, jsonb) to authenticated;

-- 올라가면 그 글에도 주소를 적음
create or replace function private.home_post_finish(p_id uuid, p_url text, p_image text) returns void
language plpgsql security definer set search_path = '' as $$
declare h public.home_posts; v_idx bigint := substring(p_url from '[?&]idx=([0-9]+)')::bigint; r public.content_reviews; v_first text;
begin
  if p_url !~ '^https://(www\.)?thewklyn\.com/[^[:space:]]+$' or v_idx is null then raise exception '홈페이지 글 주소를 확인해 주세요.' using errcode = '22023'; end if;
  update public.home_posts set status = '올림', url = p_url, imweb_idx = v_idx, posted_at = coalesce(posted_at, now()), error = null, updated_at = now(),
    image_url = case when p_image ~ '^https://cdn\.imweb\.me/[^[:space:]]+$' then p_image else image_url end
   where id = p_id and status in ('올리는 중', '확인 필요', '올림') returning * into h;
  if h.id is null then raise exception '올리는 중인 글이 아닙니다.' using errcode = '22023'; end if;
  if h.source in ('popup', 'item') then update public.popups set links = links || jsonb_build_object(h.key, p_url) where id = h.source_id; end if;
  if h.source = 'draft' then update public.auto_drafts set status = '게시함', url = regexp_replace(p_url, '^https://thewklyn', 'https://www.thewklyn'), updated_at = now() where id = h.source_id; end if;
  if exists (select 1 from public.home_posts where review_id = h.review_id and status not in ('올림', '취소')) then return; end if;
  select * into r from public.content_reviews where id = h.review_id for update;
  if r.status <> '승인' then return; end if;
  select url into v_first from public.home_posts where review_id = h.review_id and status = '올림' order by posted_at limit 1;
  update public.content_reviews set status = '게시함', posted_url = v_first, posted_at = coalesce(posted_at, now()), updated_at = now() where id = r.id;
  insert into public.content_review_notes (review_id, version, user_id, kind, body) values (r.id, r.version, h.approved_by, '게시', v_first);
end $$;

-- 홈페이지 글 ↔ 그 편의 인스타그램 · 유튜브 · 틱톡
create or replace function private.home_channel_pairs() returns table(idx bigint, review_id uuid)
language sql stable security definer set search_path = '' as $$
  with own as (
    select h.imweb_idx as idx, h.review_id from public.home_posts h where h.status = '올림' and h.imweb_idx is not null
    union select private.home_idx(r.posted_url), r.id from public.content_reviews r where r.status = '게시함'
    union select private.home_idx(p.url), p.review_id from public.content_posts p where p.media = 'homepage'
  )
  select x.idx, x.review_id from (
    select o.idx, o.review_id from own o
    union select o.idx, s.review_id from own o join public.trend_articles t on t.home_review_id = o.review_id join public.studio_items s on s.id = t.studio_id
    union select o.idx, a.feed_review_id from own o join public.interview_articles a on a.home_review_id = o.review_id
    union select o.idx, s.review_id from own o join public.auto_drafts d on d.home_review_id = o.review_id join public.auto_slots s on s.id = d.slot_id
    union select o.idx, v.value::uuid from own o join public.popup_stories y on y.home_review_id = o.review_id
      cross join lateral jsonb_array_elements_text(case when jsonb_typeof(y.home_doc -> 'reels') = 'array' then y.home_doc -> 'reels' else '[]'::jsonb end) v
      where v.value ~ '^[0-9a-f-]{36}$'
    union select u.n::bigint, a.review_id from public.auto_slots a cross join lateral unnest(a.used) u(n) where a.line = 'howto' and u.n ~ '^[0-9]{6,15}$'
    union select c.idx, c.review_id from public.home_channels c where c.review_id is not null
  ) x where x.idx is not null and x.review_id is not null
$$;

-- 홈페이지의 글 목록(팝업 순례 · 특집기사 칸)에 시리즈 글도. 공개된 글의 제목 · 첫 문단만 나감
create or replace function public.home_channel_feed() returns jsonb
language sql stable security definer set search_path = '' as $$
  with got as (
    select distinct on (p.idx, u.media) p.idx, u.media, u.url from private.home_channel_pairs() p join private.home_channel_urls() u on u.review_id = p.review_id order by p.idx, u.media, u.at desc
  ), hand as (
    select c.idx, m.media, m.url from public.home_channels c cross join lateral (values ('instagram', c.instagram), ('youtube', c.youtube), ('tiktok', c.tiktok)) m(media, url) where m.url is not null
  ), every as (
    select coalesce(h.idx, g.idx) as idx, coalesce(h.media, g.media) as media, coalesce(h.url, g.url) as url from hand h full join got g on g.idx = h.idx and g.media = h.media
  ), feature as (
    select h.imweb_idx as idx, h.title, h.image_url, h.posted_at, y.updated_at as edited, y.home_doc as doc
      from public.home_posts h join public.popup_stories y on y.home_review_id = h.review_id where h.source = 'story' and h.status = '올림' and h.imweb_idx is not null
    union all select h.imweb_idx, h.title, h.image_url, h.posted_at, h.posted_at, d.home_doc
      from public.home_posts h join public.auto_drafts d on d.id = h.source_id where h.source = 'draft' and h.status = '올림' and h.imweb_idx is not null and d.home_doc is not null
  )
  select jsonb_build_object(
    'links', (select coalesce(jsonb_object_agg(e.idx, e.o), '{}') from (select idx, jsonb_object_agg(media, url) as o from every group by idx) e),
    'stories', (select coalesce(jsonb_agg(jsonb_build_object('idx', f.idx, 'title', f.title, 'image', f.image_url, 'posted', f.posted_at, 'edited', f.edited,
        'series', f.doc ->> 'series', 'region', f.doc ->> 'region', 'lead', f.doc ->> 'lead', 'key', f.doc -> 'key', 'photo_by', f.doc ->> 'photoBy') order by f.posted_at desc), '[]') from feature f))
$$;

-- 글이 생기는 편: 2027-01-01 편부터(트렌드 원고의 시작일은 그대로). 그 릴스를 이은 기사가 이미 있으면 같은 글을 또 쓰지 않음
create or replace function public.auto_drafts_take(p_trend boolean default true, p_asked boolean default true) returns setof public.auto_drafts
language plpgsql security definer set search_path = '' as $$
declare v_today date := (now() at time zone 'Asia/Seoul')::date; v_from date := date '2027-01-04';
begin
  update public.auto_drafts set status = case when tries >= 3 then '고칠 것' else '대기' end, error = '쓰다가 멈췄습니다.', updated_at = now()
    where status = '쓰는 중' and tried_at < now() - interval '12 minutes';
  -- 나흘 앞까지. 그날 사람이 넣은 원고가 있으면 쓰지 않는다
  if p_trend then
    insert into public.auto_drafts (kind, day)
      select 'trend', d::date from generate_series(greatest(v_today + 1, v_from), v_today + 4, interval '1 day') d
      where not exists (select 1 from public.trend_articles a where a.publish_on = d::date and a.removed_at is null)
      on conflict do nothing;
  end if;
  insert into public.auto_drafts (kind, day, line, form, slot_id, stage)
    select 'post', s.day, s.line, s.form, s.id, '쓰기' from public.auto_slots s
    where s.day >= greatest(date '2027-01-01', v_today - 3) and s.status in ('확인 대기', '승인', '올리는 중', '올림') and s.line not in ('trend', 'interview')
      and not exists (select 1 from public.popup_stories y where y.removed_at is null and y.home_review_id is not null and y.home_doc -> 'reels' ? s.review_id::text)
    on conflict (slot_id) do nothing;
  return query with t as (
    select id from public.auto_drafts where kind = 'trend' and status = '대기' and day > v_today and case when asked_at is null then p_trend else p_asked end
      and (tries = 0 or tried_at is null or tried_at < now() - interval '40 minutes') order by day limit 1 for update skip locked),
  p as (
    select id from public.auto_drafts where kind = 'post' and status = '대기' and (asked_at is null or p_asked)
      and (tries = 0 or tried_at is null or tried_at < now() - interval '40 minutes') order by day, created_at limit 1 for update skip locked)
  update public.auto_drafts a set status = '쓰는 중', tried_at = now(), tries = a.tries + 1, updated_at = now()
    where a.id in (select id from t union all select id from p) returning a.*;
end $$;

-- 실제 크롬으로 해 봐야 아는 것
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('series-home-post', '제작실', 'PC', '검수자', 'SNS 편의 홈페이지 글이 함께 올라가는지',
   E'제작 › 한 주 편성에서 확인 대기인 편을 엽니다.\n아래 홈페이지 글까지 읽고 맞으면 ''확인하고 배포''를 누릅니다.\n올라가는 시각이 지난 뒤 ''배포 상태 보기''를 누릅니다.\n''올림''이 된 글의 주소를 눌러 봅니다.',
   '홈페이지에 글과 사진이 순서대로 보이고, 같은 편이 한 번만 올라가 있습니다.', '/review?s=make', '2027-01-01', 1200)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

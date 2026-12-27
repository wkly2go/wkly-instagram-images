-- 홈페이지에 저절로 올리기 (2026-12-27 대표 '홈페이지에는 자동으로 업데이트 할 수 있는 구조를 만들고 홈페이지에 팝업 스케줄 배포하기 중요해 만들어')
-- 검수자가 '확인하고 배포'를 누른 글만 줄을 서고, 홈페이지에 로그인된 PC 크롬의 '홈페이지 올리기' 탭이 하나씩 꺼내 올린다.
-- 올라갔는지 모르면 '확인 필요'로 멈추고 다시 올리지 않는다(같은 글이 두 번 올라가지 않게).

create table if not exists public.home_posts (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.content_reviews (id) on delete cascade,
  key text not null default 'home' check (char_length(key) between 1 and 60),
  source text not null check (source in ('popup', 'item', 'trend', 'interview', 'draft')),
  source_id uuid,
  board text not null check (board in ('schedule', 'POPUP-ITEMS', 'trend', 'interview')),
  category text not null check (char_length(category) between 1 and 40),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  html text not null check (char_length(html) between 1 and 200000 and html !~* '<\s*(script|style|iframe|object|embed|form)|javascript:|\son[a-z]+\s*='),
  photos uuid[] not null check (cardinality(photos) between 1 and 20),
  pop jsonb,
  status text not null default '승인' check (status in ('승인', '올리는 중', '올림', '확인 필요', '실패', '취소')),
  publish_at timestamptz not null default now(),
  approved_by uuid not null,
  approved_at timestamptz not null default now(),
  claimed_at timestamptz,
  tries integer not null default 0,
  url text,
  imweb_idx bigint,
  posted_at timestamptz,
  image_url text,
  error text,
  updated_at timestamptz not null default now()
);
create unique index if not exists home_posts_one on public.home_posts (review_id, key) where status <> '취소';
create index if not exists home_posts_wait on public.home_posts (publish_at) where status in ('승인', '올리는 중');
create index if not exists home_posts_new on public.home_posts (approved_at desc);
alter table public.home_posts enable row level security;
create policy home_posts_read on public.home_posts for select to authenticated using ((select public.is_active_member()));
revoke all on public.home_posts from anon, authenticated;
grant select on public.home_posts to authenticated;

-- 올리는 PC 가 켜져 있는지 (한 줄)
create table if not exists public.home_runner (one boolean primary key default true check (one), seen_at timestamptz not null default now(), version text, note text);
alter table public.home_runner enable row level security;
create policy home_runner_read on public.home_runner for select to authenticated using ((select public.is_active_member()));
revoke all on public.home_runner from anon, authenticated;
grant select on public.home_runner to authenticated;

-- 줄 세우기: 승인된 '홈페이지' 글만, 그 검수에 올린 사진만. 이미 줄에 있는 것은 그대로 둠
create or replace function public.home_post_add(p_review uuid, p_posts jsonb, p_at timestamptz default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); r public.content_reviews; x jsonb; v_photos uuid[]; n integer := 0;
begin
  if not private.review_is_reviewer(v_me) then raise exception '검수자만 홈페이지에 배포할 수 있습니다.' using errcode = '42501'; end if;
  if jsonb_typeof(p_posts) is distinct from 'array' or jsonb_array_length(p_posts) not between 1 and 20 then raise exception '올릴 글을 확인해 주세요.' using errcode = '22023'; end if;
  select * into r from public.content_reviews where id = p_review and removed_at is null for update;
  if not found or r.kind <> '홈페이지' or r.status <> '승인' then raise exception '승인된 홈페이지 글만 배포할 수 있습니다.' using errcode = '22023'; end if;
  for x in select value from jsonb_array_elements(p_posts) loop
    select coalesce(array_agg(value::uuid order by ordinality), '{}') into v_photos from jsonb_array_elements_text(x -> 'photos') with ordinality;
    if cardinality(v_photos) = 0 or exists (select 1 from unnest(v_photos) p where not exists (
      select 1 from public.content_review_files f where f.id = p and f.review_id = r.id and f.version = r.version and f.mime like 'image/%')) then
      raise exception '검수에 올린 사진만 쓸 수 있습니다.' using errcode = '22023';
    end if;
    insert into public.home_posts (review_id, key, source, source_id, board, category, title, html, photos, pop, publish_at, approved_by)
    values (r.id, coalesce(x ->> 'key', 'home'), x ->> 'source', (x ->> 'source_id')::uuid, x ->> 'board', x ->> 'category', btrim(x ->> 'title'), x ->> 'html', v_photos,
      nullif(x -> 'pop', 'null'::jsonb), greatest(coalesce(p_at, now()), now()), v_me)
    on conflict (review_id, key) where status <> '취소' do nothing;
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;

-- 하나 꺼내기: 때가 된 것 하나만, 10~21시만. 10분 넘게 소식이 없으면 올라갔는지 모르는 것
create or replace function public.home_post_claim(p_version text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare h public.home_posts; v_hour integer := extract(hour from now() at time zone 'Asia/Seoul');
begin
  if not private.review_is_reviewer((select auth.uid())) then raise exception '검수자 계정으로 열어 주세요.' using errcode = '42501'; end if;
  insert into public.home_runner (one, seen_at, version) values (true, now(), left(p_version, 20))
    on conflict (one) do update set seen_at = now(), version = excluded.version;
  update public.home_posts set status = '확인 필요', error = '올리는 중에 멈췄습니다. 홈페이지에 올라갔는지 확인해 주세요.', updated_at = now()
   where status = '올리는 중' and claimed_at < now() - interval '10 minutes';
  if v_hour not between 10 and 20 or btrim(p_version) = '' or exists (select 1 from public.home_posts where status = '올리는 중') then return null; end if;
  update public.home_posts set status = '올리는 중', claimed_at = now(), tries = tries + 1, error = null, updated_at = now()
   where id = (select q.id from public.home_posts q join public.content_reviews r on r.id = q.review_id and r.removed_at is null and r.status in ('승인', '게시함')
                where q.status = '승인' and q.publish_at <= now() order by q.publish_at, q.approved_at, q.key limit 1 for update of q skip locked)
  returning * into h;
  if h.id is null then return null; end if;
  return jsonb_build_object('id', h.id, 'board', h.board, 'category', h.category, 'title', h.title, 'html', h.html,
    'photos', (select jsonb_agg(f.path order by t.n) from unnest(h.photos) with ordinality t (id, n) join public.content_review_files f on f.id = t.id));
end $$;

-- 올린 뒤: 주소를 자료에 적고, 그 검수의 글이 모두 올라갔으면 배포완료
create or replace function private.home_post_finish(p_id uuid, p_url text, p_image text)
returns void language plpgsql security definer set search_path = '' as $$
declare h public.home_posts; v_idx bigint := substring(p_url from '[?&]idx=([0-9]+)')::bigint; r public.content_reviews; v_first text;
begin
  if p_url !~ '^https://(www\.)?thewklyn\.com/[^[:space:]]+$' or v_idx is null then raise exception '홈페이지 글 주소를 확인해 주세요.' using errcode = '22023'; end if;
  update public.home_posts set status = '올림', url = p_url, imweb_idx = v_idx, posted_at = coalesce(posted_at, now()), error = null, updated_at = now(),
    image_url = case when p_image ~ '^https://cdn\.imweb\.me/[^[:space:]]+$' then p_image else image_url end
   where id = p_id and status in ('올리는 중', '확인 필요', '올림') returning * into h;
  if h.id is null then raise exception '올리는 중인 글이 아닙니다.' using errcode = '22023'; end if;
  if h.source in ('popup', 'item') then update public.popups set links = links || jsonb_build_object(h.key, p_url) where id = h.source_id; end if;
  if exists (select 1 from public.home_posts where review_id = h.review_id and status not in ('올림', '취소')) then return; end if;
  select * into r from public.content_reviews where id = h.review_id for update;
  if r.status <> '승인' then return; end if;
  select url into v_first from public.home_posts where review_id = h.review_id and status = '올림' order by posted_at limit 1;
  update public.content_reviews set status = '게시함', posted_url = v_first, posted_at = coalesce(posted_at, now()), updated_at = now() where id = r.id;
  insert into public.content_review_notes (review_id, version, user_id, kind, body) values (r.id, r.version, h.approved_by, '게시', v_first);
end $$;
create or replace function public.home_post_done(p_id uuid, p_url text, p_image text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.review_is_reviewer((select auth.uid())) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  perform private.home_post_finish(p_id, p_url, p_image);
end $$;

-- 못 올림. p_sure = 저장을 누르기 전이라 올라가지 않은 것이 분명함 → 5분 뒤 다시(세 번까지)
create or replace function public.home_post_fail(p_id uuid, p_error text, p_sure boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.review_is_reviewer((select auth.uid())) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  update public.home_posts set status = case when not p_sure then '확인 필요' when tries >= 3 then '실패' else '승인' end,
    publish_at = case when p_sure and tries < 3 then now() + interval '5 minutes' else publish_at end, error = left(coalesce(p_error, ''), 300), updated_at = now()
   where id = p_id and status = '올리는 중';
end $$;

-- 화면에서: 다시 올리기 · 취소 · 올라간 주소 적기
create or replace function public.home_post_set(p_id uuid, p_act text, p_url text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.review_is_reviewer((select auth.uid())) then raise exception '검수자만 할 수 있습니다.' using errcode = '42501'; end if;
  if p_act = 'retry' then
    update public.home_posts set status = '승인', tries = 0, publish_at = now(), error = null, updated_at = now() where id = p_id and status in ('실패', '확인 필요');
  elsif p_act = 'cancel' then
    update public.home_posts set status = '취소', updated_at = now() where id = p_id and status in ('승인', '실패', '확인 필요');
  elsif p_act = 'url' then
    perform private.home_post_finish(p_id, btrim(p_url), null); return;
  else raise exception '할 일을 확인해 주세요.' using errcode = '22023';
  end if;
  if not found then raise exception '그사이 상태가 바뀌었습니다. 새로 불러와 주세요.' using errcode = '22023'; end if;
end $$;

-- 홈페이지 일정표가 가져가는 것: 이미 공개한 팝업 스케줄의 일정 · 장소뿐 (홈페이지에 그대로 보이는 내용)
create or replace function public.home_popup_feed()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(h.pop || jsonb_build_object('title', h.title, 'imweb_idx', h.imweb_idx, 'image_url', h.image_url) order by h.posted_at), '[]')
    from public.home_posts h where h.source = 'popup' and h.status = '올림' and h.pop is not null and h.posted_at > now() - interval '14 days'
$$;

revoke all on function private.home_post_finish(uuid, text, text) from public, anon, authenticated;
revoke all on function public.home_post_add(uuid, jsonb, timestamptz), public.home_post_claim(text), public.home_post_done(uuid, text, text), public.home_post_fail(uuid, text, boolean), public.home_post_set(uuid, text, text), public.home_popup_feed() from public, anon;
grant execute on function public.home_post_add(uuid, jsonb, timestamptz), public.home_post_claim(text), public.home_post_done(uuid, text, text), public.home_post_fail(uuid, text, boolean), public.home_post_set(uuid, text, text) to authenticated;
grant execute on function public.home_popup_feed() to anon, authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-home-auto', '제작실', 'PC', '관리자', '''확인하고 배포''를 누른 팝업 스케줄이 홈페이지에 저절로 올라가는지',
   E'홈페이지에 로그인된 PC 크롬에 ''홈페이지 올리기'' 확장을 넣고 /home-post 탭을 열어 둡니다.\n제작 첫 화면의 홈페이지에서 팝업 스케줄 한 편을 열어 ''확인하고 배포''를 누릅니다.\n5분 안에 상태가 ''배포완료''가 되는지 보고 주소를 엽니다.',
   '홈페이지 팝업 스케줄에 글이 한 번만 올라가고, 사진과 분류가 맞습니다.', '/review?s=make', '2026-12-27', 1258)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';

-- 유튜브 직접 연결 · 채팅 승인으로 올리기 (2026-12-24 대표 '유튜브 무료로 업데이트할 수 있는 다른 도구 찾아봐' · '너가 모두 대시해야해 우리 완전 자동화 프로그램이 필요해')
--  ① 유튜브는 YouTube Data API 로 바로 올린다(무료 · 하루 100편). 회사 구글 로그인 앱을 같이 쓰고, 갱신 토큰은 금고 YOUTUBE_REFRESH_TOKEN 에만
--  ② 대표가 채팅에서 승인한 릴스는 private.reel_order 로 같은 서버 함수(reel-publish)가 올린다. 승인한 사람 · 시각 · 승인한 말을 함께 남기고, 승인 글 없이는 시작되지 않는다
alter table public.reel_posts add column if not exists via text not null default 'buffer' check (via in ('buffer', 'youtube', 'hand'));

create or replace function public.youtube_token_get()
returns text language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'YOUTUBE_REFRESH_TOKEN' limit 1
$$;
create or replace function public.youtube_token_set(p_value text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if length(coalesce(p_value, '')) not between 20 and 1000 then raise exception '토큰 형식을 확인해 주세요.' using errcode = '22023'; end if;
  select id into v_id from vault.secrets where name = 'YOUTUBE_REFRESH_TOKEN';
  if v_id is null then perform vault.create_secret(p_value, 'YOUTUBE_REFRESH_TOKEN', '유튜브 채널에 릴스 올리기 (reel-publish 함수)');
  else perform vault.update_secret(v_id, p_value); end if;
end $$;
-- 화면에는 연결됐는지만
create or replace function public.publish_ready()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when (select public.is_active_member()) then jsonb_build_object(
    'buffer', exists (select 1 from vault.secrets where name = 'BUFFER_API_KEY'),
    'youtube', exists (select 1 from vault.secrets where name = 'YOUTUBE_REFRESH_TOKEN')) end
$$;

-- 올리기 시작(20261224070000)에 '어느 길로 올리는지'만 더함
create or replace function public.reel_publish_begin(p_review uuid, p_version integer, p_user uuid, p_posts jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.content_reviews; f public.content_review_files; v_posts jsonb;
begin
  if not private.review_is_reviewer(p_user) then raise exception '검수자만 올릴 수 있습니다.' using errcode = '42501'; end if;
  select * into r from public.content_reviews where id = p_review and removed_at is null for update;
  if not found or r.kind <> '릴스' or r.status not in ('승인', '게시함') then raise exception '승인된 릴스만 올릴 수 있습니다.' using errcode = '22023'; end if;
  if r.version <> p_version then raise exception '그사이 고친 버전이 올라왔습니다. 화면을 새로 고쳐 주세요.' using errcode = '40001'; end if;
  -- 이 단추 없이 사람이 이미 올린 것은 다시 올리지 않는다
  if r.status = '게시함' and not exists (select 1 from public.reel_posts p where p.review_id = r.id) then raise exception '이미 게시한 릴스입니다.' using errcode = '22023'; end if;
  if (select count(*) from public.content_review_files x where x.review_id = r.id and x.version = r.version) <> 1 then raise exception '영상 하나짜리 릴스만 올릴 수 있습니다.' using errcode = '22023'; end if;
  select * into f from public.content_review_files x where x.review_id = r.id and x.version = r.version;
  if f.mime <> 'video/mp4' or f.drive_file_id is null then raise exception '드라이브에 원본 영상이 아직 없습니다. 10분쯤 뒤에 다시 눌러 주세요.' using errcode = '22023'; end if;
  if coalesce(jsonb_typeof(p_posts), '') <> 'array' or jsonb_array_length(p_posts) not between 1 and 3 then raise exception '올릴 채널을 골라 주세요.' using errcode = '22023'; end if;
  -- 파일을 옮기다 멈춘 것은 올라간 것이 없으니 실패로 돌린다
  update public.reel_posts set status = '실패', error = '파일을 옮기다 멈췄습니다.', updated_at = now() where review_id = r.id and status = '준비' and updated_at < now() - interval '15 minutes';
  -- 같은 원본 파일을 다른 항목으로 이미 올린 채널도 막는다
  if exists (select 1 from jsonb_array_elements(p_posts) x join public.reel_posts p on p.service = x ->> 'service' and p.status <> '실패'
      where p.review_id = r.id or exists (select 1 from public.content_review_files o where o.review_id = p.review_id and o.version = p.version and o.drive_file_id = f.drive_file_id)) then
    raise exception '이미 올렸거나 올리는 중인 채널이 있습니다.' using errcode = '23505'; end if;
  with made as (
    insert into public.reel_posts (review_id, version, service, via, account, body, title, due_at, created_by)
    select r.id, r.version, x ->> 'service', coalesce(x ->> 'via', 'buffer'), left(coalesce(x ->> 'account', ''), 100), coalesce(x ->> 'body', ''), coalesce(x ->> 'title', ''), nullif(x ->> 'at', '')::timestamptz, p_user from jsonb_array_elements(p_posts) x
    returning id, service)
  select jsonb_object_agg(service, id) into v_posts from made;
  return jsonb_build_object('posts', v_posts, 'drive', f.drive_file_id, 'name', f.name, 'title', r.title);
end $$;

-- 채팅에서 승인한 것의 기록 (누가 · 언제 · 어떤 말로)
create table if not exists public.reel_orders (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.content_reviews (id) on delete cascade,
  version integer not null,
  services text[] not null check (cardinality(services) between 1 and 3 and services <@ array['instagram', 'youtube', 'tiktok']),
  caption text not null check (char_length(caption) between 1 and 5000),
  title text not null default '' check (char_length(title) <= 100),
  -- 유튜브 커버 그림(드라이브). 없으면 제작실이 만든 커버
  cover_drive_id text check (cover_drive_id ~ '^[A-Za-z0-9_-]{10,100}$'),
  approved_by uuid not null references public.profiles (id),
  approval text not null check (char_length(btrim(approval)) between 2 and 500),
  approved_at timestamptz not null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  error text check (char_length(error) <= 400)
);
create index if not exists reel_orders_review_idx on public.reel_orders (review_id);
create index if not exists reel_orders_approved_by_idx on public.reel_orders (approved_by);
alter table public.reel_orders enable row level security;
revoke all on table public.reel_orders from anon, authenticated;
grant select on table public.reel_orders to authenticated;
grant all on table public.reel_orders to service_role;
create policy reel_orders_read on public.reel_orders for select to authenticated using ((select public.is_active_member()));

-- 대표의 승인 글이 있을 때만. 화면 · 서버 함수에서는 부를 수 없고 DB 관리 권한으로만 부른다(예약 작업에 붙이지 말 것)
--  p: { review | drive · name · size · label, services, caption, title, cover, by, approval, approved_at }
create or replace function private.reel_order(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_by uuid := (p ->> 'by')::uuid; v_said text := btrim(coalesce(p ->> 'approval', '')); v_when timestamptz := (p ->> 'approved_at')::timestamptz;
  v_services text[] := array(select jsonb_array_elements_text(p -> 'services')); r public.content_reviews; v_order uuid;
begin
  if not private.review_is_reviewer(v_by) then raise exception '검수자의 승인만 쓸 수 있습니다.' using errcode = '42501'; end if;
  if char_length(v_said) < 2 or v_when is null or v_when > now() + interval '1 minute' or v_when < now() - interval '3 days' then raise exception '승인한 말과 시각이 필요합니다.' using errcode = '22023'; end if;
  if p ? 'review' then
    select * into r from public.content_reviews where id = (p ->> 'review')::uuid and removed_at is null for update;
    if not found or r.status not in ('검수 대기', '승인', '게시함') then raise exception '올릴 수 있는 릴스가 아닙니다.' using errcode = '22023'; end if;
  else
    if coalesce(p ->> 'drive', '') !~ '^[A-Za-z0-9_-]{10,100}$' then raise exception '드라이브 파일이 필요합니다.' using errcode = '22023'; end if;
    insert into public.content_reviews (title, kind, caption, created_by) values (left(btrim(p ->> 'label'), 80), '릴스', left(btrim(p ->> 'caption'), 5000), v_by) returning * into r;
    insert into public.content_review_files (review_id, version, sort, name, mime, size, drive_file_id)
      values (r.id, 1, 1, left(btrim(p ->> 'name'), 200), 'video/mp4', greatest((p ->> 'size')::bigint, 1), p ->> 'drive');
    insert into public.content_review_notes (review_id, version, user_id, kind) values (r.id, 1, v_by, '올림');
  end if;
  if r.status = '검수 대기' then
    update public.content_reviews set status = '승인', decided_by = v_by, decided_at = now(), updated_at = now() where id = r.id;
    insert into public.content_review_notes (review_id, version, user_id, kind, body) values (r.id, r.version, v_by, '승인', left('채팅에서 승인: ' || v_said, 2000));
  end if;
  insert into public.reel_orders (review_id, version, services, caption, title, cover_drive_id, approved_by, approval, approved_at)
    values (r.id, r.version, v_services, p ->> 'caption', coalesce(p ->> 'title', ''), p ->> 'cover', v_by, left(v_said, 500), v_when) returning id into v_order;
  perform net.http_post(url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/reel-publish', headers := '{"Content-Type":"application/json"}'::jsonb, body := jsonb_build_object('action', 'order', 'id', v_order), timeout_milliseconds := 10000);
  return v_order;
end $$;
-- 결과를 다시 받아 오기 (올리지는 않음)
create or replace function private.reel_order_check(p_id uuid)
returns bigint language sql security definer set search_path = '' as $$
  select net.http_post(url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/reel-publish', headers := '{"Content-Type":"application/json"}'::jsonb, body := jsonb_build_object('action', 'order', 'id', p_id), timeout_milliseconds := 10000)
$$;
-- 이미 손으로 올린 채널을 적어 두어 '배포하기'로 다시 올라가지 않게
create or replace function private.reel_posted_by_hand(p_review uuid, p_by uuid, p_urls jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.content_reviews;
begin
  if not private.review_is_reviewer(p_by) then raise exception '검수자만 적을 수 있습니다.' using errcode = '42501'; end if;
  select * into r from public.content_reviews where id = p_review and removed_at is null and status in ('승인', '게시함') for update;
  if not found then raise exception '승인된 릴스가 아닙니다.' using errcode = '22023'; end if;
  insert into public.reel_posts (review_id, version, service, via, status, url, created_by)
    select r.id, r.version, k, 'hand', '올림', v, p_by from jsonb_each_text(p_urls) x(k, v);
  update public.content_reviews set status = '게시함', posted_url = coalesce(posted_url, p_urls ->> 'instagram', p_urls ->> 'youtube', p_urls ->> 'tiktok'), posted_at = coalesce(posted_at, now()), updated_at = now() where id = r.id;
end $$;

-- 제작실 밖에서 만들어 올린 릴스의 배포 기록 (목록에 '배포완료'로 보이고, 같은 촬영본을 다시 올리기 전에 알려 줌). 아무 데도 올리지 않는다
--  p: { title, caption, urls, posted_at, by, folder(촬영 폴더 · 없어도 됨) }
alter table public.content_reviews add column if not exists source_folder text check (char_length(source_folder) <= 500);
create or replace function private.reel_posted_record(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_by uuid := (p ->> 'by')::uuid; v_at timestamptz := (p ->> 'posted_at')::timestamptz; v_id uuid;
begin
  if v_at is null or v_at > now() then raise exception '올린 시각이 필요합니다.' using errcode = '22023'; end if;
  if coalesce(jsonb_typeof(p -> 'urls'), '') <> 'object' or p -> 'urls' = '{}'::jsonb then raise exception '게시물 주소가 필요합니다.' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_each_text(p -> 'urls') u join public.reel_posts o on o.url = u.value) then raise exception '이미 적어 둔 게시물입니다.' using errcode = '23505'; end if;
  insert into public.content_reviews (title, kind, caption, status, created_by, source_folder, posted_at)
    values (left(btrim(p ->> 'title'), 80), '릴스', left(btrim(coalesce(p ->> 'caption', '')), 5000), '승인', v_by, p ->> 'folder', v_at) returning id into v_id;
  perform private.reel_posted_by_hand(v_id, v_by, p -> 'urls');
  return v_id;
end $$;

-- 한 번만 시작된다. 이미 시작한 것은 항목 번호만 돌려주고 다시 올리지 않는다
create or replace function public.reel_order_claim(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.reel_orders;
begin
  update public.reel_orders set started_at = now() where id = p_id and started_at is null and created_at > now() - interval '15 minutes' returning * into o;
  if found then return jsonb_build_object('order', to_jsonb(o)); end if;
  select * into o from public.reel_orders where id = p_id;
  if not found or o.started_at is null then return null; end if;
  return jsonb_build_object('review', o.review_id);
end $$;
create or replace function public.reel_order_fail(p_id uuid, p_error text)
returns void language sql security definer set search_path = '' as $$ update public.reel_orders set error = left(p_error, 400) where id = p_id $$;

revoke all on function public.youtube_token_get(), public.youtube_token_set(text), public.publish_ready(), public.reel_order_claim(uuid), public.reel_order_fail(uuid, text) from public, anon, authenticated;
revoke all on function private.reel_order(jsonb), private.reel_order_check(uuid), private.reel_posted_by_hand(uuid, uuid, jsonb), private.reel_posted_record(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.publish_ready() to authenticated;
grant execute on function public.youtube_token_get(), public.youtube_token_set(text), public.reel_order_claim(uuid), public.reel_order_fail(uuid, text) to service_role;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-youtube-direct', '마케팅', 'PC', '대표', '유튜브를 연결하고 바로 올라가는지',
   E'콘텐츠 제작실 › 제작 › 촬영 영상 편집 가운데 ''채널 연결''에서 ''유튜브 연결''을 누릅니다.\n더위클리 유튜브 채널을 고르고 모두 허용합니다.\n다음에 올리는 릴스의 ''배포하기''에서 유튜브가 날짜 예약 없이 바로 올라가는지 봅니다.',
   '연결된 채널 이름이 더위클리로 보이고, 유튜브 쇼츠에 바로 공개되며 고른 커버가 보입니다.', '/review?m=video', '2026-12-24', 1276)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

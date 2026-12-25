-- 제작실 '배포하기' (2026-12-24 대표 '이트라넷에 배포하기 버튼도 만들어' · '인트라넷에서 배포할 수 있게 만들어')
--  완성된 릴스 한 편을 검수자가 눌러 인스타그램 · 유튜브 · 틱톡에 한 번에 올린다 (서버 함수 reel-publish · Buffer 무료 요금제)
--  자동 게시가 아니다: 검수자가 누를 때만, 한 채널에 한 번만. 무료 요금제는 유튜브가 하루 한 편이라, 넘으면 확인 창에 보여 준 날짜로 예약한다(due_at).
--  열쇠는 금고(BUFFER_API_KEY)에만 두고 화면으로 되돌려 주지 않는다
alter table public.content_reviews add column if not exists reel_job_id uuid references public.video_edit_jobs (id) on delete set null;
create unique index if not exists content_reviews_reel_job_idx on public.content_reviews (reel_job_id) where reel_job_id is not null;

create table if not exists public.reel_posts (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.content_reviews (id) on delete cascade,
  version integer not null,
  service text not null check (service in ('instagram', 'youtube', 'tiktok')),
  account text not null default '' check (char_length(account) <= 100),
  body text not null default '' check (char_length(body) <= 5000),
  title text not null default '' check (char_length(title) <= 100),
  -- 예약: 하루 한도를 넘어 due_at 에 올라가도록 Buffer 에 맡김
  due_at timestamptz,
  -- 준비: 파일을 옮기는 중(실패해도 올라간 것 없음) · 올리는 중: Buffer 에 맡김 · 확인 필요: 올라갔는지 알 수 없어 다시 누를 수 없음
  status text not null default '준비' check (status in ('준비', '올리는 중', '예약', '올림', '실패', '확인 필요') and (status <> '예약' or due_at is not null)),
  buffer_id text,
  url text check (url is null or (char_length(url) <= 500 and url ~ '^https://')),
  error text check (error is null or char_length(error) <= 400),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- 한 채널에 두 번 올라가지 않게: 실패한 것만 다시 올릴 수 있다
create unique index if not exists reel_posts_once_idx on public.reel_posts (review_id, service) where status <> '실패';
create index if not exists reel_posts_review_idx on public.reel_posts (review_id, created_at);
create index if not exists reel_posts_created_by_idx on public.reel_posts (created_by);
alter table public.reel_posts enable row level security;
revoke all on table public.reel_posts from anon, authenticated;
grant select on table public.reel_posts to authenticated;
grant all on table public.reel_posts to service_role;
drop policy if exists reel_posts_read on public.reel_posts;
create policy reel_posts_read on public.reel_posts for select to authenticated using ((select public.is_active_member()));

-- 열쇠: 관리자만 넣고, 서버 함수만 읽는다
create or replace function public.buffer_key_set(p_value text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v text := btrim(coalesce(p_value, ''));
begin
  if not public.is_admin() then raise exception '관리자만 연결할 수 있습니다.' using errcode = '42501'; end if;
  select id into v_id from vault.secrets where name = 'BUFFER_API_KEY';
  if v = '' then if v_id is not null then delete from vault.secrets where id = v_id; end if; return; end if;
  if length(v) not between 20 and 1000 or v ~ '\s' then raise exception '열쇠 형식을 확인해 주세요.' using errcode = '22023'; end if;
  if v_id is null then perform vault.create_secret(v, 'BUFFER_API_KEY', '릴스 배포 (reel-publish 함수)');
  else perform vault.update_secret(v_id, v); end if;
end $$;
create or replace function public.buffer_key_ready()
returns boolean language sql stable security definer set search_path = '' as $$
  select (select public.is_active_member()) and exists (select 1 from vault.secrets where name = 'BUFFER_API_KEY')
$$;
create or replace function public.buffer_key_get()
returns text language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'BUFFER_API_KEY' limit 1
$$;

-- 완성된 릴스를 검수 항목으로 (이미 있으면 그것을 돌려줌). 파일은 서버 함수가 찾아 넘긴다
create or replace function public.reel_review_save(p_job uuid, p_user uuid, p_title text, p_caption text, p_path text, p_size bigint, p_drive text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_job public.video_edit_jobs; r public.content_reviews;
begin
  if not private.review_person(p_user) then raise exception '팀원만 할 수 있습니다.' using errcode = '42501'; end if;
  select * into v_job from public.video_edit_jobs where id = p_job and status = '완료' and removed_at is null for update;
  if not found then raise exception '완성된 릴스가 아닙니다.' using errcode = '22023'; end if;
  select * into r from public.content_reviews where reel_job_id = p_job;
  if found then
    if r.status = '내림' then raise exception '지운 자료에 있는 릴스입니다. 지운 자료에서 되돌려 주세요.' using errcode = '22023'; end if;
    return r.id;
  end if;
  insert into public.content_reviews (title, kind, caption, created_by, reel_job_id) values (left(btrim(p_title), 80), '릴스', left(btrim(p_caption), 5000), v_job.created_by, p_job) returning * into r;
  insert into public.content_review_files (review_id, version, sort, name, mime, size, path, drive_file_id)
    values (r.id, 1, 1, left(btrim(p_title), 190) || '.mp4', 'video/mp4', greatest(p_size, 1), p_path, p_drive);
  insert into public.content_review_notes (review_id, version, user_id, kind) values (r.id, 1, p_user, '올림');
  perform private.review_notify_reviewers(r.id, '검수 요청: ' || r.title, '릴스 완성본이 올라왔습니다.', p_user);
  return r.id;
end $$;

-- 올리기 시작: 검수자가 승인한 지금 버전의 릴스만. 이미 올렸거나 올리는 중인 채널이 끼어 있으면 통째로 거절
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
  if exists (select 1 from public.reel_posts p, jsonb_array_elements(p_posts) x where p.review_id = r.id and p.status <> '실패' and p.service = x ->> 'service') then
    raise exception '이미 올렸거나 올리는 중인 채널이 있습니다.' using errcode = '23505'; end if;
  with made as (
    insert into public.reel_posts (review_id, version, service, account, body, title, due_at, created_by)
    select r.id, r.version, x ->> 'service', left(coalesce(x ->> 'account', ''), 100), coalesce(x ->> 'body', ''), coalesce(x ->> 'title', ''), nullif(x ->> 'at', '')::timestamptz, p_user from jsonb_array_elements(p_posts) x
    returning id, service)
  select jsonb_object_agg(service, id) into v_posts from made;
  return jsonb_build_object('posts', v_posts, 'drive', f.drive_file_id, 'name', f.name, 'title', r.title);
end $$;

-- 결과 적기. 예약해 둔 것 말고 모두 끝났고 하나라도 올라갔으면 '게시함'으로 바꾸고 주소를 남긴다
create or replace function public.reel_publish_mark(p_post uuid, p_status text, p_buffer text default null, p_url text default null, p_error text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.reel_posts; r public.content_reviews; v_url text;
begin
  select * into v from public.reel_posts where id = p_post;
  if not found then return; end if;
  select * into r from public.content_reviews where id = v.review_id for update;
  update public.reel_posts set status = p_status, buffer_id = coalesce(p_buffer, buffer_id), url = case when p_url ~ '^https://' then left(p_url, 500) else url end,
    error = case when p_status in ('실패', '확인 필요') then left(p_error, 400) end, updated_at = now() where id = p_post and status not in ('올림', '실패') returning * into v;
  if not found then return; end if;
  if exists (select 1 from public.reel_posts where review_id = r.id and status in ('준비', '올리는 중')) or not exists (select 1 from public.reel_posts where review_id = r.id and status = '올림') then return; end if;
  select p.url into v_url from public.reel_posts p where p.review_id = r.id and p.status = '올림' and p.url is not null order by array_position(array['instagram', 'youtube', 'tiktok'], p.service) limit 1;
  update public.content_reviews set status = '게시함', posted_url = coalesce(posted_url, v_url), posted_at = coalesce(posted_at, now()), updated_at = now() where id = r.id and status in ('승인', '게시함');
  if r.status = '승인' then
    insert into public.content_review_notes (review_id, version, user_id, kind, body) values (r.id, r.version, v.created_by, '게시', coalesce(v_url, ''));
    perform private.review_notify_makers(r.id, r.created_by, '게시됨: ' || r.title, '배포하기로 올렸습니다.', v.created_by);
  end if;
end $$;

revoke all on function public.buffer_key_set(text), public.buffer_key_ready(), public.buffer_key_get(), public.reel_review_save(uuid, uuid, text, text, text, bigint, text),
  public.reel_publish_begin(uuid, integer, uuid, jsonb), public.reel_publish_mark(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.buffer_key_set(text), public.buffer_key_ready() to authenticated;
grant execute on function public.buffer_key_get(), public.reel_review_save(uuid, uuid, text, text, text, bigint, text), public.reel_publish_begin(uuid, integer, uuid, jsonb), public.reel_publish_mark(uuid, text, text, text, text) to service_role;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-reel-publish', '마케팅', 'PC', '대표', '배포하기로 세 채널에 올라가는지',
   E'콘텐츠 제작실 › 제작 › 촬영 영상 편집에서 실제로 올릴 릴스의 ''배포하기''를 누릅니다.\n채널, 영상, 글을 확인하고 올리기를 누릅니다.\n몇 분 뒤 같은 화면에서 채널마다 ''올림''과 게시물 주소를 확인합니다.',
   '인스타그램, 유튜브, 틱톡에 한 번씩만 올라가고, 유튜브와 틱톡에는 AI 목소리 표시가 보입니다.', '/review?m=video', '2026-12-24', 1275)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

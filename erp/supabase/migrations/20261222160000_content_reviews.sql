-- 콘텐츠 검수함 (2026-12-22 대표 '최선의 선택으로 해주고 개발 시작해' · '시스템 점검부터 기획서 만들어 보고해')
-- 제작은 밖(Claude · 맥 편집실)에서, 인트라넷은 전 직원이 완성본을 보고 의견을 남기고 검수자가 승인 · 수정 요청하는 한 화면(/review)만.
--  - 표 넷은 팀원이 읽기만. 쓰기는 모두 아래 함수로(누가 무엇을 할 수 있는지 서버가 판단).
--  - 원본은 드라이브 '콘텐츠 검수함 (인트라넷)/올리기/<제목>' · 보관함 review-files 는 미리보기 사본(게시 30일 뒤 지움).
--  - 서버 함수 review-sync 가 10분마다: 드라이브에 새로 놓인 폴더를 올리고, 화면에서 올린 것 · 수정 요청서를 드라이브에 새 파일로 남김.

create table if not exists public.content_reviews (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 80),
  kind text not null default '피드' check (kind in ('피드', '릴스', '스토리', '홈페이지', '기타')),
  caption text not null default '' check (char_length(caption) <= 5000),
  status text not null default '검수 대기' check (status in ('검수 대기', '수정 요청', '승인', '게시함', '내림')),
  version integer not null default 1 check (version between 1 and 99),
  created_by uuid references public.profiles (id) on delete set null,
  drive_folder_id text unique,
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  posted_url text check (posted_url is null or (char_length(posted_url) <= 500 and posted_url ~ '^https://')),
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists content_reviews_updated_idx on public.content_reviews (updated_at desc);
create index if not exists content_reviews_created_by_idx on public.content_reviews (created_by);
create index if not exists content_reviews_decided_by_idx on public.content_reviews (decided_by);

create table if not exists public.content_review_files (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.content_reviews (id) on delete cascade,
  version integer not null,
  sort integer not null default 0,
  name text not null check (char_length(name) between 1 and 200),
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'video/mp4')),
  size bigint not null check (size > 0),
  path text unique,
  drive_file_id text,
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  check (path is not null or drive_file_id is not null)
);
create index if not exists content_review_files_review_idx on public.content_review_files (review_id, version, sort);
create unique index if not exists content_review_files_drive_idx on public.content_review_files (review_id, drive_file_id) where drive_file_id is not null;
create index if not exists content_review_files_push_idx on public.content_review_files (created_at) where drive_file_id is null;

create table if not exists public.content_review_notes (
  id bigint generated always as identity primary key,
  review_id uuid not null references public.content_reviews (id) on delete cascade,
  version integer not null,
  user_id uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('의견', '수정 요청', '승인', '게시', '올림')),
  body text not null default '' check (char_length(body) <= 2000),
  file_id uuid references public.content_review_files (id) on delete set null,
  at_sec numeric(7, 1) check (at_sec is null or at_sec >= 0),
  drive_file_id text,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists content_review_notes_review_idx on public.content_review_notes (review_id, id);
create index if not exists content_review_notes_user_idx on public.content_review_notes (user_id);
create index if not exists content_review_notes_file_idx on public.content_review_notes (file_id);
create index if not exists content_review_notes_push_idx on public.content_review_notes (id) where kind = '수정 요청' and drive_file_id is null;

-- 누가 만들고 누가 검수하는지 (한 줄) — 비어 있으면 관리자가 검수. 화면에서 관리자가 고름(이름을 여기 적지 않음)
create table if not exists public.content_review_roles (
  one boolean primary key default true check (one),
  makers uuid[] not null default '{}',
  reviewers uuid[] not null default '{}',
  updated_at timestamptz not null default now()
);
insert into public.content_review_roles default values on conflict do nothing;

alter table public.content_reviews enable row level security;
alter table public.content_review_files enable row level security;
alter table public.content_review_notes enable row level security;
alter table public.content_review_roles enable row level security;
revoke all on table public.content_reviews, public.content_review_files, public.content_review_notes, public.content_review_roles from anon, authenticated;
grant select on table public.content_reviews, public.content_review_files, public.content_review_notes, public.content_review_roles to authenticated;
grant all on table public.content_reviews, public.content_review_files, public.content_review_notes, public.content_review_roles to service_role;
drop policy if exists content_reviews_read on public.content_reviews;
create policy content_reviews_read on public.content_reviews for select to authenticated using ((select public.is_active_member()));
drop policy if exists content_review_files_read on public.content_review_files;
create policy content_review_files_read on public.content_review_files for select to authenticated using ((select public.is_active_member()));
drop policy if exists content_review_notes_read on public.content_review_notes;
create policy content_review_notes_read on public.content_review_notes for select to authenticated using ((select public.is_active_member()));
drop policy if exists content_review_roles_read on public.content_review_roles;
create policy content_review_roles_read on public.content_review_roles for select to authenticated using ((select public.is_active_member()));

-- 미리보기 보관함 (비공개 · 100MB). 팀원은 '<항목>/v<버전>/<파일>' 자리에 새로 올리기 · 보기만 — 덮어쓰기 · 지우기 없음
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('review-files', 'review-files', false, 104857600, array['image/jpeg', 'image/png', 'image/webp', 'video/mp4'])
on conflict (id) do nothing;
drop policy if exists review_files_read on storage.objects;
create policy review_files_read on storage.objects for select to authenticated
  using (bucket_id = 'review-files' and (select public.is_active_member()));
drop policy if exists review_files_insert on storage.objects;
create policy review_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'review-files' and (select public.is_active_member())
    and name ~ '^[0-9a-f-]{36}/v[0-9]{1,2}/[0-9a-f-]{36}\.(jpg|png|webp|mp4)$');

-- ── 안에서만 쓰는 것
create or replace function private.review_person(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = p_user and p.active and not p.is_agent)
$$;
create or replace function private.review_is_reviewer(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = p_user and p.active and not p.is_agent
    and (p.role = 'admin' or p.id = any (select unnest(r.reviewers) from public.content_review_roles r)))
$$;
create or replace function private.review_notify_reviewers(p_id uuid, p_title text, p_body text, p_except uuid)
returns void language sql security definer set search_path = '' as $$
  select public.notify(p.id, '승인', p_title, p_body, '/review?id=' || p_id)
    from public.profiles p, public.content_review_roles r
   where p.active and not p.is_agent and p.id is distinct from p_except
     and case when exists (select 1 from public.profiles x where x.active and x.id = any (r.reviewers)) then p.id = any (r.reviewers) else p.role = 'admin' end
$$;
create or replace function private.review_notify_makers(p_id uuid, p_maker uuid, p_title text, p_body text, p_except uuid)
returns void language sql security definer set search_path = '' as $$
  select public.notify(p.id, '승인', p_title, p_body, '/review?id=' || p_id)
    from public.profiles p, public.content_review_roles r
   where p.active and not p.is_agent and p.id is distinct from p_except
     and case when p_maker is not null then p.id = p_maker else p.id = any (r.makers) end
$$;
revoke all on function private.review_person(uuid), private.review_is_reviewer(uuid), private.review_notify_reviewers(uuid, text, text, uuid), private.review_notify_makers(uuid, uuid, text, text, uuid) from public, anon, authenticated;

-- ── 화면이 부르는 것
-- 올리기: p_version 1 = 새 항목 · 지금 버전 + 1 = 새 버전 (그사이 다른 사람이 올렸으면 거절). 파일은 먼저 보관함에 올라가 있어야 함
create or replace function public.content_review_submit(p_id uuid, p_version integer, p_title text, p_kind text, p_caption text, p_files jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  r public.content_reviews;
  v_title text := left(btrim(coalesce(p_title, '')), 80);
  v_n integer := jsonb_array_length(coalesce(p_files, '[]'::jsonb));
  v_in integer;
begin
  if not private.review_person(v_me) then raise exception '올릴 수 없는 계정입니다.' using errcode = '42501'; end if;
  if v_title = '' then raise exception '제목을 적어 주세요.' using errcode = '22023'; end if;
  if v_n < 1 or v_n > 20 then raise exception '파일은 1개부터 20개까지 올릴 수 있습니다.' using errcode = '22023'; end if;
  select * into r from public.content_reviews where id = p_id for update;
  if p_version = 1 then
    if found then raise exception '이미 올린 항목입니다. 화면을 새로 고쳐 주세요.' using errcode = '40001'; end if;
    insert into public.content_reviews (id, title, kind, caption, created_by) values (p_id, v_title, p_kind, btrim(coalesce(p_caption, '')), v_me);
  else
    if not found then raise exception '항목을 찾지 못했습니다.' using errcode = '22023'; end if;
    if r.version + 1 <> p_version or r.status not in ('검수 대기', '수정 요청') then
      raise exception '그사이 내용이 바뀌었습니다. 화면을 새로 고쳐 주세요.' using errcode = '40001';
    end if;
    update public.content_reviews set title = v_title, kind = p_kind, caption = btrim(coalesce(p_caption, '')), version = p_version,
      status = '검수 대기', decided_by = null, decided_at = null, updated_at = now() where id = p_id;
  end if;
  -- 크기 · 형식은 보낸 값이 아니라 보관함에 실제로 있는 것을 적음
  insert into public.content_review_files (review_id, version, sort, name, mime, size, path)
  select p_id, p_version, f.n::integer, left(coalesce(nullif(btrim(f.x ->> 'name'), ''), '파일'), 200), o.metadata ->> 'mimetype', (o.metadata ->> 'size')::bigint, o.name
    from jsonb_array_elements(p_files) with ordinality as f (x, n)
    join storage.objects o on o.bucket_id = 'review-files' and o.name = f.x ->> 'path'
   where o.name like p_id::text || '/v' || p_version || '/%';
  get diagnostics v_in = row_count;
  if v_in <> v_n then raise exception '올라가지 않은 파일이 있습니다. 다시 올려 주세요.' using errcode = '22023'; end if;
  insert into public.content_review_notes (review_id, version, user_id, kind) values (p_id, p_version, v_me, '올림');
  perform private.review_notify_reviewers(p_id, '검수 요청: ' || v_title, case when p_version > 1 then '고친 ' || p_version || '번째 버전이 올라왔습니다.' else p_kind || ' 완성본이 올라왔습니다.' end, v_me);
end $$;

-- 승인 · 수정 요청 (검수자만 · 자기 것은 관리자만). 승인한 뒤에도 게시 전이면 수정 요청으로 되돌릴 수 있음
create or replace function public.content_review_decide(p_id uuid, p_version integer, p_ok boolean, p_body text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  r public.content_reviews;
  v_body text := left(btrim(coalesce(p_body, '')), 2000);
begin
  if not private.review_is_reviewer(v_me) then raise exception '검수자만 할 수 있습니다.' using errcode = '42501'; end if;
  select * into r from public.content_reviews where id = p_id for update;
  if not found then raise exception '항목을 찾지 못했습니다.' using errcode = '22023'; end if;
  if r.created_by = v_me and not public.is_admin() then raise exception '내가 올린 것은 다른 검수자가 확인해야 합니다.' using errcode = '42501'; end if;
  if r.version <> p_version or not (r.status = '검수 대기' or (r.status = '승인' and not p_ok)) then
    raise exception '그사이 내용이 바뀌었습니다. 화면을 새로 고쳐 주세요.' using errcode = '40001';
  end if;
  if not p_ok and v_body = '' then raise exception '고칠 점을 적어 주세요.' using errcode = '22023'; end if;
  update public.content_reviews set status = case when p_ok then '승인' else '수정 요청' end, decided_by = v_me, decided_at = now(), updated_at = now() where id = p_id;
  insert into public.content_review_notes (review_id, version, user_id, kind, body) values (p_id, p_version, v_me, case when p_ok then '승인' else '수정 요청' end, v_body);
  perform private.review_notify_makers(p_id, r.created_by, case when p_ok then '승인됨: ' else '수정 요청: ' end || r.title, case when p_ok then '게시할 수 있습니다.' else left(v_body, 300) end, v_me);
end $$;

-- 의견 (팀원 모두) — 영상은 멈춘 시각, 사진은 어느 장인지
create or replace function public.content_review_note(p_id uuid, p_version integer, p_body text, p_file uuid default null, p_at numeric default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid());
begin
  if not private.review_person(v_me) then raise exception '의견을 남길 수 없는 계정입니다.' using errcode = '42501'; end if;
  if btrim(coalesce(p_body, '')) = '' then raise exception '의견을 적어 주세요.' using errcode = '22023'; end if;
  if not exists (select 1 from public.content_reviews r where r.id = p_id and r.status <> '내림' and p_version between 1 and r.version) then
    raise exception '항목을 찾지 못했습니다.' using errcode = '22023';
  end if;
  if p_file is not null and not exists (select 1 from public.content_review_files f where f.id = p_file and f.review_id = p_id and f.version = p_version) then
    raise exception '파일을 찾지 못했습니다.' using errcode = '22023';
  end if;
  insert into public.content_review_notes (review_id, version, user_id, kind, body, file_id, at_sec)
  values (p_id, p_version, v_me, '의견', left(btrim(p_body), 2000), p_file, round(p_at, 1));
end $$;

-- 게시했어요 (승인된 것만 · 주소는 나중에 적어도 됨)
create or replace function public.content_review_posted(p_id uuid, p_url text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_url text := nullif(btrim(coalesce(p_url, '')), '');
  r public.content_reviews;
begin
  if not private.review_person(v_me) then raise exception '게시 기록을 남길 수 없는 계정입니다.' using errcode = '42501'; end if;
  if v_url is not null and v_url !~ '^https://' then raise exception '게시물 주소는 https:// 로 시작해야 합니다.' using errcode = '22023'; end if;
  select * into r from public.content_reviews where id = p_id for update;
  if not found or r.status not in ('승인', '게시함') then raise exception '승인된 것만 게시로 표시할 수 있습니다.' using errcode = '22023'; end if;
  update public.content_reviews set status = '게시함', posted_url = v_url, posted_at = coalesce(posted_at, now()), updated_at = now() where id = p_id;
  if r.status = '승인' then insert into public.content_review_notes (review_id, version, user_id, kind, body) values (p_id, r.version, v_me, '게시', coalesce(v_url, '')); end if;
end $$;

-- 내리기 (올린 사람 · 관리자 · 지우지 않고 목록에서만 뺌 · 드라이브 파일은 그대로)
create or replace function public.content_review_remove(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.content_reviews set status = '내림', updated_at = now()
   where id = p_id and status <> '게시함' and (public.is_admin() or (created_by = (select auth.uid()) and private.review_person((select auth.uid()))));
  if not found then raise exception '올린 사람이나 관리자만 내릴 수 있고, 게시한 것은 내릴 수 없습니다.' using errcode = '42501'; end if;
end $$;

create or replace function public.content_review_roles_save(p_makers uuid[], p_reviewers uuid[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception '관리자만 할 수 있습니다.' using errcode = '42501'; end if;
  update public.content_review_roles set updated_at = now(),
    makers = array(select p.id from public.profiles p where p.active and not p.is_agent and p.id = any (coalesce(p_makers, '{}'))),
    reviewers = array(select p.id from public.profiles p where p.active and not p.is_agent and p.id = any (coalesce(p_reviewers, '{}')))
  where one;
end $$;

-- ── 서버 함수 review-sync 만 부르는 것
-- 드라이브 폴더 한 버전 올리기. 이미 있는 항목에 같은 버전이면 늦게 온 파일만 더함(검수 대기일 때)
create or replace function public.content_review_import(p_id uuid, p_folder text, p_version integer, p_title text, p_kind text, p_caption text, p_files jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.content_reviews;
  v_new boolean := false;
begin
  if jsonb_array_length(coalesce(p_files, '[]'::jsonb)) < 1 then raise exception '파일이 없습니다.' using errcode = '22023'; end if;
  select * into r from public.content_reviews where drive_folder_id = p_folder for update;
  if not found then
    if p_version <> 1 then raise exception '항목이 없습니다.' using errcode = '22023'; end if;
    insert into public.content_reviews (id, title, kind, caption, drive_folder_id) values (p_id, left(p_title, 80), p_kind, left(btrim(coalesce(p_caption, '')), 5000), p_folder);
    v_new := true;
  elsif r.id <> p_id then raise exception '다른 항목입니다.' using errcode = '40001';
  elsif p_version = r.version + 1 and r.status in ('검수 대기', '수정 요청') then
    update public.content_reviews set version = p_version, status = '검수 대기', decided_by = null, decided_at = null, updated_at = now(),
      caption = coalesce(nullif(left(btrim(coalesce(p_caption, '')), 5000), ''), caption) where id = p_id;
    v_new := true;
  elsif p_version <> r.version or r.status <> '검수 대기' then raise exception '지금은 더할 수 없습니다.' using errcode = '40001';
  end if;
  insert into public.content_review_files (review_id, version, sort, name, mime, size, path, drive_file_id)
  select p_id, p_version, (f.x ->> 'sort')::integer, left(f.x ->> 'name', 200), f.x ->> 'mime', (f.x ->> 'size')::bigint, f.x ->> 'path', f.x ->> 'drive_file_id'
    from jsonb_array_elements(p_files) as f (x)
  on conflict (review_id, drive_file_id) where drive_file_id is not null do nothing;
  if v_new then
    insert into public.content_review_notes (review_id, version, kind) values (p_id, p_version, '올림');
    select * into r from public.content_reviews where id = p_id;
    perform private.review_notify_reviewers(p_id, '검수 요청: ' || r.title, case when p_version > 1 then '고친 ' || p_version || '번째 버전이 올라왔습니다.' else r.kind || ' 완성본이 올라왔습니다.' end, null);
  end if;
end $$;

-- 드라이브로 보낼 것 집기 (5분 안에 다른 실행이 집은 것은 건너뜀)
create or replace function public.content_review_claim()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_files jsonb; v_notes jsonb;
begin
  with c as (
    select f.id from public.content_review_files f where f.drive_file_id is null and (f.claimed_at is null or f.claimed_at < now() - interval '5 minutes')
     order by f.created_at limit 20 for update skip locked
  ), u as (update public.content_review_files f set claimed_at = now() from c where f.id = c.id returning f.*)
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'review_id', u.review_id, 'version', u.version, 'sort', u.sort, 'name', u.name, 'mime', u.mime, 'size', u.size, 'path', u.path,
    'title', r.title, 'caption', r.caption, 'folder', r.drive_folder_id, 'created_at', r.created_at) order by u.review_id, u.version, u.sort), '[]'::jsonb)
    into v_files from u join public.content_reviews r on r.id = u.review_id;
  with c as (
    select n.id from public.content_review_notes n join public.content_reviews r on r.id = n.review_id
     where n.kind = '수정 요청' and n.drive_file_id is null and r.drive_folder_id is not null and (n.claimed_at is null or n.claimed_at < now() - interval '5 minutes')
     order by n.id limit 20 for update of n skip locked
  ), u as (update public.content_review_notes n set claimed_at = now() from c where n.id = c.id returning n.*)
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'version', u.version, 'body', u.body, 'folder', r.drive_folder_id, 'title', r.title,
    'notes', (select coalesce(jsonb_agg(jsonb_build_object('body', x.body, 'at_sec', x.at_sec, 'file', f.name) order by x.id), '[]'::jsonb)
                from public.content_review_notes x left join public.content_review_files f on f.id = x.file_id
               where x.review_id = u.review_id and x.version = u.version and x.kind = '의견'))), '[]'::jsonb)
    into v_notes from u join public.content_reviews r on r.id = u.review_id;
  return jsonb_build_object('files', v_files, 'notes', v_notes);
end $$;

-- 지워도 되는 보관함 사본: 어느 항목에도 안 묶인 하루 지난 것 · 게시(내림) 30일 지났고 드라이브에 원본이 있는 것
create or replace function public.content_review_stale()
returns setof text language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o where o.bucket_id = 'review-files' and o.created_at < now() - interval '1 day'
    and not exists (select 1 from public.content_review_files f where f.path = o.name)
  union all
  select f.path from public.content_review_files f join public.content_reviews r on r.id = f.review_id
   where f.path is not null and f.drive_file_id is not null and r.status in ('게시함', '내림') and r.updated_at < now() - interval '30 days'
  limit 100
$$;

revoke all on function public.content_review_submit(uuid, integer, text, text, text, jsonb), public.content_review_decide(uuid, integer, boolean, text), public.content_review_note(uuid, integer, text, uuid, numeric),
  public.content_review_posted(uuid, text), public.content_review_remove(uuid), public.content_review_roles_save(uuid[], uuid[]) from public, anon;
grant execute on function public.content_review_submit(uuid, integer, text, text, text, jsonb), public.content_review_decide(uuid, integer, boolean, text), public.content_review_note(uuid, integer, text, uuid, numeric),
  public.content_review_posted(uuid, text), public.content_review_remove(uuid), public.content_review_roles_save(uuid[], uuid[]) to authenticated;
revoke all on function public.content_review_import(uuid, text, integer, text, text, text, jsonb), public.content_review_claim(), public.content_review_stale() from public, anon, authenticated;
grant execute on function public.content_review_import(uuid, text, integer, text, text, text, jsonb), public.content_review_claim(), public.content_review_stale() to service_role;

-- 10분마다 (드라이브에 새 폴더가 놓였는지는 불러 봐야 알 수 있어 늘 부름 · 무료 한도 안: 하루 144번)
create or replace function private.review_sync_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/review-sync',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := '{}'::jsonb,
    timeout_milliseconds := 140000);
end $$;
revoke all on function private.review_sync_tick() from public, anon, authenticated;
select cron.schedule('review_sync', '4,14,24,34,44,54 * * * *', 'select private.review_sync_tick()');

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('review-drive-in', '검수함', 'PC', '누구나', '드라이브에 넣은 완성본이 검수함에 저절로 올라오는지',
   E'드라이브 ''콘텐츠 검수함 (인트라넷) › 올리기'' 안에 제목으로 새 폴더를 만듭니다.\n완성본과 게시 문구를 적은 ''글.txt''를 넣습니다.\n15분 뒤 마케팅 › ''검수함''을 엽니다.',
   '폴더 이름이 제목인 항목이 ''검수 대기''에 있고 사진이나 영상, 게시 문구가 보입니다. 검수자에게 알림이 옵니다.', '/review', '2026-12-22', 1200),
  ('review-phone', '검수함', '휴대폰', '관리자', '휴대폰에서 영상을 보고 수정을 요청할 수 있는지',
   E'홈의 ''검수 대기'' 줄을 누릅니다.\n영상을 틀어 봅니다.\n''수정 요청''을 누르고 고칠 점을 적어 보냅니다.',
   '영상이 소리와 함께 나오고, 보낸 뒤 ''수정 요청''으로 옮겨집니다. 드라이브의 그 폴더에 ''수정요청'' 글 파일이 생깁니다.', '/review', '2026-12-22', 1210)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

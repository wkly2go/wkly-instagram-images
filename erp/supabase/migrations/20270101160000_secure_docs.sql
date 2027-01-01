-- 회사 자료실 › 보안 문서 (2027-01-01 대표 '보안 문서 탭을 만들어 승인받은 사람만 별도의 비밀번호를 입력해야 열람할 수 있게 만들어')
--  - 회사 자료(company_docs · company-files)와 표 · 보관함을 나눈다: 비서 · 검색 · 공유 링크 · 드라이브 저장이 닿지 않는다
--  - 표는 모두 private 에 두고 아래 함수로만 읽고 쓴다. 승인 · 비밀번호 · 열린 시간을 서버가 확인한다 (관리자도 비밀번호를 넣어야 열림)
--  - 비밀번호는 bcrypt 값만. 다섯 번 틀리면 15분 쉼. 열린 시간은 20분, 로그인한 그 기기(session_id)에서만
--  - 비밀번호를 받는 두 함수는 결과를 돌려주지 않는다(returns void): 부르는 쪽이 결과에 조건을 걸어 틀린 횟수와 기록을 되돌리는 길이 있어서다. 결과는 secure_docs_state 로 따로 묻는다 — 바꾸지 말 것
--  - 파일 주소 만들기 · 복사 · S3 · 이어 올리기는 보관함 규칙이 막는다(주소는 승인을 거둬도 살아 있음). 등록한 뒤 바뀐 파일은 열지 않는다
--  - 파일은 secure_doc_get 을 부른 사람 · 기기만 5분 동안 받을 수 있어, 보거나 받은 일이 늘 기록에 남는다
create table if not exists private.secure_docs (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 120),
  note text not null default '' check (length(note) <= 200),
  company text not null default '공통' check (company in ('공통', '아트리어', '더위클리')),
  file_path text not null unique, file_version text not null, file_name text not null, file_size bigint not null default 0, mime text not null default '',
  created_by uuid not null, created_at timestamptz not null default now()
);
create table if not exists private.secure_people (user_id uuid primary key, allowed_by uuid, allowed_at timestamptz not null default now());
create table if not exists private.secure_pass (one boolean primary key default true check (one), hash text not null, set_by uuid not null, set_at timestamptz not null default now());
create table if not exists private.secure_unlock (user_id uuid not null, session_id text not null, until timestamptz not null, primary key (user_id, session_id));
create table if not exists private.secure_fail (user_id uuid primary key, n int not null default 0, wait_until timestamptz);
create table if not exists private.secure_log (
  id bigint generated always as identity primary key, at timestamptz not null default now(),
  user_id uuid not null, session_id text, what text not null, title text not null default '', path text
);
create index if not exists secure_log_read_idx on private.secure_log (user_id, path, at desc) where path is not null;
revoke all on private.secure_docs, private.secure_people, private.secure_pass, private.secure_unlock, private.secure_fail, private.secure_log from public, anon, authenticated;
alter table private.secure_docs enable row level security; alter table private.secure_people enable row level security; alter table private.secure_pass enable row level security;
alter table private.secure_unlock enable row level security; alter table private.secure_fail enable row level security; alter table private.secure_log enable row level security;

create or replace function private.secure_owner() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.active and p.role = 'admin' and not coalesce(p.is_agent, false)) $$;
/* 승인받은 사람: 관리자와 관리자가 고른 사람 팀원 (AI 계정 제외) */
create or replace function private.secure_allowed() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.active and not coalesce(p.is_agent, false)
    and (p.role = 'admin' or exists (select 1 from private.secure_people s where s.user_id = p.id))) $$;
create or replace function private.secure_session() returns text language sql stable set search_path = '' as $$ select nullif(auth.jwt() ->> 'session_id', '') $$;
create or replace function private.secure_ok() returns boolean language sql stable security definer set search_path = '' as $$
  select private.secure_allowed() and exists (select 1 from private.secure_unlock u where u.user_id = auth.uid() and u.session_id = private.secure_session() and u.until > now()) $$;
create or replace function private.secure_need() returns void language plpgsql stable security definer set search_path = '' as $$
begin if not private.secure_ok() then raise exception '잠겨 있습니다. 비밀번호를 다시 넣어 주세요.' using errcode = '42501'; end if; end $$;

/* 비밀번호 확인 한 곳: 같은 사람의 시도는 한 번에 하나씩 세고, 틀린 것도 기록이 남게 오류로 되돌리지 않는다 */
create or replace function private.secure_check(p text) returns text language plpgsql security definer set search_path = '' as $$
declare f private.secure_fail; h text; me uuid := auth.uid();
begin
  insert into private.secure_fail (user_id) values (me) on conflict do nothing;
  select * into f from private.secure_fail where user_id = me for update;
  if f.wait_until > now() then return '쉼'; end if;
  select hash into h from private.secure_pass;
  if h is null then return '없음'; end if;
  if extensions.crypt(coalesce(p, ''), h) = h then update private.secure_fail set n = 0, wait_until = null where user_id = me; return '맞음'; end if;
  update private.secure_fail set n = case when f.n >= 4 then 0 else f.n + 1 end, wait_until = case when f.n >= 4 then now() + interval '15 minutes' end where user_id = me;
  insert into private.secure_log (user_id, session_id, what) values (me, private.secure_session(), '비밀번호 틀림');
  return case when f.n >= 4 then '쉼' else '틀림' end;
end $$;
/* 방금(10분 안) 로그인했는가: 비밀번호를 잊은 관리자가 새로 정할 때만 */
create or replace function private.secure_fresh_login() returns boolean language sql stable set search_path = '' as $$
  select coalesce((select max((x ->> 'timestamp')::bigint) from jsonb_array_elements(case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]' end) x
    where jsonb_typeof(x) = 'object' and x ->> 'timestamp' ~ '^\d{1,12}$'), 0) > extract(epoch from now()) - 600 $$;

/* 보관함에 있는 파일의 판 — 다시 올리면 달라진다 */
create or replace function private.secure_version(p_name text) returns text language sql stable security definer set search_path = '' as $$
  select coalesce(o.version, o.metadata ->> 'eTag') from storage.objects o where o.bucket_id = 'secure-files' and o.name = p_name $$;
/* 승인받은 사람이 그만두면(active 꺼짐) 승인도 지운다 — 다시 켜져도 새로 승인해야 한다 */
create or replace function private.secure_people_left() returns trigger language plpgsql security definer set search_path = '' as $$
begin delete from private.secure_people where user_id = new.id; delete from private.secure_unlock where user_id = new.id; return null; end $$;
drop trigger if exists profiles_secure_left on public.profiles;
create trigger profiles_secure_left after update of active on public.profiles for each row when (old.active and not new.active) execute function private.secure_people_left();

create or replace function public.secure_docs_state() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.secure_allowed() then return jsonb_build_object('allowed', false); end if;
  return jsonb_build_object('allowed', true, 'owner', private.secure_owner(), 'ready', exists (select 1 from private.secure_pass),
    'set_at', case when private.secure_owner() then (select set_at from private.secure_pass) end,
    'left', coalesce((select ceil(extract(epoch from u.until - now()))::int from private.secure_unlock u where u.user_id = auth.uid() and u.session_id = private.secure_session() and u.until > now()), 0),
    'wait', coalesce((select ceil(extract(epoch from f.wait_until - now()))::int from private.secure_fail f where f.user_id = auth.uid() and f.wait_until > now()), 0));
end $$;
create or replace function public.secure_docs_unlock(p_pass text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.secure_allowed() then raise exception '승인받은 사람만 열 수 있습니다.' using errcode = '42501'; end if;
  if private.secure_session() is null then raise exception '다시 로그인한 뒤 열어 주세요.' using errcode = '42501'; end if;
  if private.secure_check(p_pass) = '맞음' then
    delete from private.secure_unlock where until <= now();
    insert into private.secure_unlock values (auth.uid(), private.secure_session(), now() + interval '20 minutes') on conflict (user_id, session_id) do update set until = excluded.until;
    insert into private.secure_log (user_id, session_id, what) values (auth.uid(), private.secure_session(), '잠금 풂');
  end if;
end $$;
create or replace function public.secure_docs_lock() returns void language sql security definer set search_path = '' as $$
  delete from private.secure_unlock where user_id = auth.uid() and session_id = private.secure_session() $$;
/* 정하기 · 바꾸기: 관리자만. 이미 있으면 지금 비밀번호를 넣거나, 잊었으면 방금 다시 로그인했어야 한다. 바꾸면 모두 잠긴다 */
create or replace function public.secure_docs_password(p_new text, p_now text default null) returns void language plpgsql security definer set search_path = '' as $$
declare h text;
begin
  if not private.secure_owner() then raise exception '비밀번호는 관리자만 정할 수 있습니다.' using errcode = '42501'; end if;
  if length(coalesce(p_new, '')) < 8 or octet_length(p_new) > 72 then raise exception '비밀번호는 8자부터 정해 주세요. 너무 길면 줄여 주세요.'; end if;
  h := extensions.crypt(p_new, extensions.gen_salt('bf', 10)); -- 확인보다 먼저: 걸린 시간으로 맞고 틀림을 알 수 없게
  if exists (select 1 from private.secure_pass) then
    if nullif(p_now, '') is null then
      if not private.secure_fresh_login() then raise exception '로그아웃한 뒤 다시 로그인하고, 10분 안에 여기서 정해 주세요.' using errcode = '42501'; end if;
    elsif private.secure_check(p_now) <> '맞음' then return;
    end if;
  end if;
  insert into private.secure_pass (hash, set_by) values (h, auth.uid())
    on conflict (one) do update set hash = excluded.hash, set_by = excluded.set_by, set_at = now();
  delete from private.secure_unlock where true; delete from private.secure_fail where true;
  insert into private.secure_log (user_id, session_id, what) values (auth.uid(), private.secure_session(), '비밀번호 정함');
end $$;
create or replace function public.secure_docs_people() returns setof uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.secure_owner() then raise exception '관리자만 볼 수 있습니다.' using errcode = '42501'; end if;
  return query select user_id from private.secure_people;
end $$;
create or replace function public.secure_docs_allow(p_user uuid, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
declare who text;
begin
  if not private.secure_owner() then raise exception '열람할 사람은 관리자만 정할 수 있습니다.' using errcode = '42501'; end if;
  select name into who from public.profiles where id = p_user and active and not coalesce(is_agent, false);
  if p_on and who is null then raise exception '승인할 수 없는 계정입니다.'; end if;
  if p_on then insert into private.secure_people (user_id, allowed_by) values (p_user, auth.uid()) on conflict do nothing;
  else delete from private.secure_people where user_id = p_user; delete from private.secure_unlock where user_id = p_user; end if;
  insert into private.secure_log (user_id, session_id, what, title) values (auth.uid(), private.secure_session(), case when p_on then '열람 승인' else '승인 거둠' end, coalesce(who, ''));
end $$;
create or replace function public.secure_docs_list() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.secure_need();
  return coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'note', d.note, 'company', d.company, 'file_name', d.file_name, 'file_size', d.file_size, 'mime', d.mime,
    'created_by', d.created_by, 'created_at', d.created_at, 'mine', private.secure_owner() or d.created_by = auth.uid()) order by d.created_at desc, d.title) from private.secure_docs d), '[]');
end $$;
/* 보기 · 내려받기: 기록을 남긴 뒤에만 자리를 알려 준다 (보관함 규칙이 이 기록을 확인) */
create or replace function public.secure_doc_get(p_id uuid, p_what text) returns text language plpgsql security definer set search_path = '' as $$
declare d private.secure_docs;
begin
  perform private.secure_need();
  if p_what is null or p_what not in ('보기', '내려받기', '지우기') then raise exception '모르는 일입니다.'; end if;
  select * into d from private.secure_docs where id = p_id;
  if d.id is null then raise exception '없는 문서입니다.'; end if;
  if p_what <> '지우기' and private.secure_version(d.file_path) is distinct from d.file_version then raise exception '올린 뒤에 파일이 바뀌어 열지 않습니다. 지우고 다시 올려 주세요.'; end if;
  if p_what = '지우기' and not (private.secure_owner() or d.created_by = auth.uid()) then raise exception '올린 사람과 관리자만 지울 수 있습니다.' using errcode = '42501'; end if;
  insert into private.secure_log (user_id, session_id, what, title, path) values (auth.uid(), private.secure_session(), p_what, d.title, d.file_path);
  return d.file_path;
end $$;
create or replace function public.secure_doc_add(p_path text, p_title text, p_note text, p_company text, p_file_name text, p_mime text) returns uuid language plpgsql security definer set search_path = '' as $$
declare o record; v uuid;
begin
  perform private.secure_need();
  select name, coalesce((metadata ->> 'size')::bigint, 0) size, private.secure_version(name) v into o from storage.objects where bucket_id = 'secure-files' and name = p_path and name like auth.uid()::text || '/%';
  if o.name is null or o.v is null then raise exception '올린 파일을 찾지 못했습니다.'; end if;
  insert into private.secure_docs (title, note, company, file_path, file_version, file_name, file_size, mime, created_by)
  values (btrim(p_title), coalesce(btrim(p_note), ''), p_company, p_path, o.v, p_file_name, o.size, coalesce(p_mime, ''), auth.uid()) returning id into v;
  insert into private.secure_log (user_id, session_id, what, title) values (auth.uid(), private.secure_session(), '올림', btrim(p_title));
  return v;
end $$;
create or replace function public.secure_doc_edit(p_id uuid, p_title text, p_note text, p_company text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.secure_need();
  update private.secure_docs set title = btrim(p_title), note = coalesce(btrim(p_note), ''), company = p_company where id = p_id and (private.secure_owner() or created_by = auth.uid());
  if not found then raise exception '올린 사람과 관리자만 고칠 수 있습니다.' using errcode = '42501'; end if;
end $$;
/* 파일을 먼저 지운 뒤에 부른다 (파일이 남아 있으면 거절) */
create or replace function public.secure_doc_remove(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare d private.secure_docs;
begin
  perform private.secure_need();
  select * into d from private.secure_docs where id = p_id and (private.secure_owner() or created_by = auth.uid());
  if d.id is null then raise exception '올린 사람과 관리자만 지울 수 있습니다.' using errcode = '42501'; end if;
  if exists (select 1 from storage.objects where bucket_id = 'secure-files' and name = d.file_path) then raise exception '파일을 지우지 못했습니다. 다시 눌러 주세요.'; end if;
  delete from private.secure_docs where id = p_id;
end $$;
create or replace function public.secure_docs_log(p_before bigint default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.secure_owner() then raise exception '기록은 관리자만 볼 수 있습니다.' using errcode = '42501'; end if;
  perform private.secure_need();
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'at', l.at, 'user_id', l.user_id, 'what', l.what, 'title', l.title) order by l.id desc) from (select * from private.secure_log where p_before is null or id < p_before order by id desc limit 200) l), '[]');
end $$;

/* 보관함: 열린 기기에서 방금 기록을 남긴 파일만 받고, 지우기는 지우기 기록이 있는 파일과 아직 등록하지 않은 내 파일만 */
create or replace function private.secure_plain_op() returns boolean language sql stable set search_path = '' as $$
  select coalesce(storage.operation(), '') !~ '(sign|copy|move|s3|tus)' $$;
/* 올린 것을 등록하지 못한 내 파일 (시간이 다 된 뒤에도 치울 수 있게 승인만 본다) */
create or replace function private.secure_my_loose(p_name text) returns boolean language sql stable security definer set search_path = '' as $$
  select private.secure_allowed() and p_name like auth.uid()::text || '/%' and not exists (select 1 from private.secure_docs d where d.file_path = p_name) $$;
create or replace function private.secure_file_put(p_name text) returns boolean language sql stable security definer set search_path = '' as $$
  select private.secure_plain_op() and private.secure_ok() and private.secure_my_loose(p_name) $$;
create or replace function private.secure_file_read(p_name text) returns boolean language sql stable security definer set search_path = '' as $$
  select private.secure_plain_op() and (private.secure_my_loose(p_name) or (private.secure_ok()
    and exists (select 1 from private.secure_log l where l.user_id = auth.uid() and l.path = p_name and l.session_id = private.secure_session() and l.at > now() - interval '5 minutes'))) $$;
create or replace function private.secure_file_drop(p_name text) returns boolean language sql stable security definer set search_path = '' as $$
  select private.secure_plain_op() and (private.secure_my_loose(p_name) or (private.secure_ok()
    and exists (select 1 from private.secure_log l where l.user_id = auth.uid() and l.path = p_name and l.session_id = private.secure_session() and l.what = '지우기' and l.at > now() - interval '5 minutes'))) $$;
insert into storage.buckets (id, name, public, file_size_limit) values ('secure-files', 'secure-files', false, 52428800) on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
drop policy if exists secure_files_read on storage.objects;
drop policy if exists secure_files_insert on storage.objects;
drop policy if exists secure_files_delete on storage.objects;
create policy secure_files_read on storage.objects for select to authenticated using (bucket_id = 'secure-files' and private.secure_file_read(name));
create policy secure_files_insert on storage.objects for insert to authenticated with check (bucket_id = 'secure-files' and private.secure_file_put(name));
create policy secure_files_delete on storage.objects for delete to authenticated using (bucket_id = 'secure-files' and private.secure_file_drop(name));

do $$ declare f record; begin
  for f in select p.oid::regprocedure::text s, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'public' and p.proname ~ '^secure_docs?_') or (n.nspname = 'private' and p.proname ~ '^secure_') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.nspname = 'public' or f.s ~ 'secure_file_(put|read|drop)' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('secure-docs', '협업·자료', 'PC', '관리자', '보안 문서가 승인받은 사람에게만 비밀번호로 열리는지',
   E'회사 자료실의 ''보안 문서''에서 비밀번호를 정하고 엽니다.\n파일 하나를 올리고 이름을 눌러 봅니다.\n''열람할 사람''에서 팀원 한 명을 켭니다.\n그 팀원 계정으로 들어가 비밀번호를 넣습니다.',
   '승인받은 팀원만 탭이 보이고 비밀번호를 넣어야 열립니다. ''열람 기록''에 두 사람이 본 시각이 남습니다.', '/company?tab=secure', '2027-01-01', 1106)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';

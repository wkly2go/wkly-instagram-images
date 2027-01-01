-- 회사 자료실 › 사업계획서 폴더를 보안 폴더로 (2027-01-02 대표 '별도의 보안폴더는 제거하고 사업계획서를 보안폴더로 만들어 대표는 비밀번호 없이 사용하게 만들어
--  직원들은 별도의 승인을 받아 1회용 비번을 받아서 접근하고 복사나 다운 캡처는 금지시켜')
--  - 잠긴 자료 = 사업계획서 폴더(company_doc_groups auto '사업계획서')에 든 것과 그 짝 PDF. 관리자는 그대로 열고, 팀원은 표 · 파일 어느 쪽으로도 읽지 못한다
--  - 팀원은 신청 → 관리자가 열 자료를 골라 승인 → 서버가 만든 1회용 번호(24시간 안에 한 번) → 그 기기에서 1시간. 번호는 bcrypt 값만 남고 승인한 화면에 한 번만 보인다
--  - 팀원에게 원본을 보내지 않는다: 승인할 때 관리자 화면이 쪽마다 그림(secure-files 의 pages/<묶음>/<쪽>.jpg)을 만들어 두고 그 그림만 읽게 한다
--  - 번호를 받는 함수는 결과를 돌려주지 않는다(returns void): 결과에 조건을 걸어 틀린 횟수를 되돌리는 길이 있어서다. 결과는 planbox_state 로 따로 묻는다 — 바꾸지 말 것
--  - 그림 주소 만들기 · 복사 · S3 는 보관함 규칙이 막고, 보기 기록을 남긴 사람 · 기기만 받는다
do $$ begin
  if exists (select 1 from private.secure_docs) or exists (select 1 from storage.objects where bucket_id = 'secure-files' and name not like 'pages/%')
    then raise exception '보안 문서에 올린 파일이 있습니다. 먼저 옮긴 뒤에 적용해 주세요.'; end if;
end $$;
drop policy if exists secure_files_read on storage.objects;
drop policy if exists secure_files_insert on storage.objects;
drop policy if exists secure_files_delete on storage.objects;
drop trigger if exists profiles_secure_left on public.profiles;
do $$ declare f record; begin
  for f in select p.oid::regprocedure::text s from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'public' and p.proname ~ '^secure_docs?_')
      or (n.nspname = 'private' and p.proname in ('secure_allowed', 'secure_ok', 'secure_need', 'secure_check', 'secure_fresh_login', 'secure_version', 'secure_people_left', 'secure_my_loose', 'secure_file_put', 'secure_file_read', 'secure_file_drop')) loop
    execute 'drop function ' || f.s;
  end loop;
end $$; -- 표(secure_docs · people · pass · unlock)는 비어 있거나 쓰지 않지만 지우지 않고 둔다. secure_log · secure_fail 은 이어 쓴다

create table if not exists private.planbox_asks (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (length(btrim(reason)) between 1 and 200), at timestamptz not null default now(),
  status text not null default '대기' check (status in ('대기', '승인', '거절', '거둠', '취소')),
  docs uuid[] not null default '{}', decided_by uuid, decided_at timestamptz,
  code_hash text, code_until timestamptz, used_at timestamptz, session_id text, open_until timestamptz
);
create unique index if not exists planbox_asks_one_idx on private.planbox_asks (user_id) where status = '대기';
create index if not exists planbox_asks_user_idx on private.planbox_asks (user_id, at desc);
/* 팀원에게 보이는 쪽 그림 한 벌. source_path 가 지금 파일과 다르면 쓰지 않는다 */
create table if not exists private.planbox_pages (
  doc_id uuid primary key references public.company_docs(id) on delete cascade, source_path text not null, dir uuid not null unique,
  n int not null check (n between 1 and 600), ratio real not null check (ratio > 0), made_at timestamptz not null default now()
);
/* 콘텐츠 제작실이 읽는 편집안의 제안 일정 — 편집안이 이 폴더에 잠겨도 팀원의 일정 화면은 이어지게 일정 부분만 따로 둔다 */
create table if not exists private.planbox_news (one boolean primary key default true check (one), text text not null, at timestamptz not null default now());
revoke all on private.planbox_asks, private.planbox_pages, private.planbox_news from public, anon, authenticated;
alter table private.planbox_asks enable row level security; alter table private.planbox_pages enable row level security; alter table private.planbox_news enable row level security;

create or replace function private.planbox_in(p_kind text, p_group uuid, p_category text, p_admin boolean) returns boolean language sql stable security definer set search_path = '' as $$
  select p_kind = '자료' and case when p_group is null then p_admin and btrim(p_category) = '사업계획서'
    else exists (select 1 from public.company_doc_groups g where g.id = p_group and g.tab = 'docs' and g.auto = '사업계획서') end $$;
create or replace function private.planbox_has(p_id uuid, p_kind text, p_group uuid, p_category text, p_admin boolean) returns boolean language sql stable security definer set search_path = '' as $$
  select private.planbox_in(p_kind, p_group, p_category, p_admin)
    or exists (select 1 from public.company_docs w where w.pdf_doc_id = p_id and private.planbox_in(w.kind, w.group_id, w.category, w.admin_only)) $$;
create or replace function private.planbox_locked(p_id uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.company_docs d where d.id = p_id and private.planbox_has(d.id, d.kind, d.group_id, d.category, d.admin_only)) $$;
create or replace function private.planbox_file(p_name text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.company_docs d where d.file_path = p_name and private.planbox_has(d.id, d.kind, d.group_id, d.category, d.admin_only)) $$;
drop policy if exists company_docs_planbox on public.company_docs;
create policy company_docs_planbox on public.company_docs as restrictive for all to authenticated
  using ((select public.is_admin()) or not private.planbox_has(id, kind, group_id, category, admin_only))
  with check ((select public.is_admin()) or not private.planbox_has(id, kind, group_id, category, admin_only));
drop policy if exists company_files_planbox on storage.objects;
create policy company_files_planbox on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'company-files' or (select public.is_admin()) or not private.planbox_file(name))
  with check (bucket_id <> 'company-files' or (select public.is_admin()) or not private.planbox_file(name));

/* 잠긴 자료의 공유 링크는 끄고, 새로 만들지 못하게 */
create or replace function private.planbox_unshare() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.company_doc_shares set revoked_at = now() where revoked_at is null and doc_id in (new.id, new.pdf_doc_id) and private.planbox_locked(doc_id);
  return null;
end $$;
drop trigger if exists company_docs_planbox_unshare on public.company_docs;
create trigger company_docs_planbox_unshare after insert or update on public.company_docs for each row execute function private.planbox_unshare();
update public.company_doc_shares set revoked_at = now() where revoked_at is null and private.planbox_locked(doc_id);
drop policy if exists company_doc_shares_planbox on public.company_doc_shares;
create policy company_doc_shares_planbox on public.company_doc_shares as restrictive for insert to authenticated with check (not private.planbox_locked(doc_id));

create or replace function private.planbox_person() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.active and not coalesce(p.is_agent, false)) $$;
create or replace function private.planbox_boss() returns void language plpgsql stable security definer set search_path = '' as $$
begin if not private.secure_owner() then raise exception '관리자만 할 수 있습니다.' using errcode = '42501'; end if; end $$;
/* 지금 이 기기에서 열려 있는 승인 */
create or replace function private.planbox_live() returns uuid language sql stable security definer set search_path = '' as $$
  select a.id from private.planbox_asks a where a.user_id = auth.uid() and a.status = '승인' and a.session_id = private.secure_session() and a.open_until > now() and private.planbox_person()
   order by a.open_until desc limit 1 $$;
create or replace function private.planbox_need() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v uuid := private.planbox_live();
begin if v is null then raise exception '잠겨 있습니다. 1회용 비밀번호로 다시 열어 주세요.' using errcode = '42501'; end if; return v; end $$;
create or replace function private.planbox_note_log(p_what text, p_title text default '', p_path text default null) returns void language sql security definer set search_path = '' as $$
  insert into private.secure_log (user_id, session_id, what, title, path) values (auth.uid(), private.secure_session(), p_what, coalesce(p_title, ''), p_path) $$;
/* 그만둔 사람의 승인은 바로 거둔다 */
create or replace function private.planbox_left() returns trigger language plpgsql security definer set search_path = '' as $$
begin update private.planbox_asks set status = '거둠', code_hash = null, open_until = null where user_id = new.id and status in ('대기', '승인'); return null; end $$;
drop trigger if exists profiles_planbox_left on public.profiles;
create trigger profiles_planbox_left after update of active on public.profiles for each row when (old.active and not new.active) execute function private.planbox_left();
/* 자료의 지금 그림을 만들 원본: 효과 버전은 짝 PDF */
create or replace function private.planbox_source(p_doc uuid) returns text language sql stable security definer set search_path = '' as $$
  select coalesce(p.file_path, d.file_path) from public.company_docs d left join public.company_docs p on p.id = d.pdf_doc_id where d.id = p_doc $$;

create or replace function public.planbox_state() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare a private.planbox_asks;
begin
  if not private.planbox_person() then return jsonb_build_object('allowed', false); end if;
  if private.secure_owner() then return jsonb_build_object('allowed', true, 'owner', true, 'waiting', (select count(*) from private.planbox_asks where status = '대기')); end if;
  -- 열려 있는 승인이 먼저, 없으면 마지막 신청 (다시 신청해도 열린 시간은 이어진다)
  select * into a from private.planbox_asks x where x.user_id = auth.uid() order by (x.id = private.planbox_live()) desc nulls last, x.at desc limit 1;
  return jsonb_build_object('allowed', true, 'owner', false, 'status', a.status, 'at', a.at, 'reason', a.reason,
    'code_until', case when a.status = '승인' and a.code_hash is not null and a.code_until > now() then a.code_until end,
    'left', case when a.id = private.planbox_live() then ceil(extract(epoch from a.open_until - now()))::int else 0 end,
    'fails', coalesce((select f.n from private.secure_fail f where f.user_id = auth.uid()), 0),
    'wait', coalesce((select ceil(extract(epoch from f.wait_until - now()))::int from private.secure_fail f where f.user_id = auth.uid() and f.wait_until > now()), 0));
end $$;
create or replace function public.planbox_ask(p_reason text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.planbox_person() or private.secure_owner() then raise exception '신청할 수 없는 계정입니다.' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_reason, ''))) not between 1 and 200 then raise exception '무엇을 왜 보려는지 적어 주세요. (200자까지)'; end if;
  insert into private.planbox_asks (user_id, reason) values (auth.uid(), btrim(p_reason)) on conflict do nothing;
  if not found then raise exception '이미 신청했습니다. 승인을 기다려 주세요.'; end if;
  perform private.planbox_note_log('열람 신청');
  insert into public.notifications (user_id, kind, title, body, link)
    select b.id, '승인', '사업계획서 열람 신청', coalesce(m.name, '팀원') || ' · ' || btrim(p_reason), '/company?plan=asks'
      from public.profiles b left join public.profiles m on m.id = auth.uid() where b.active and b.role = 'admin' and not coalesce(b.is_agent, false);
end $$;
create or replace function public.planbox_cancel() returns void language sql security definer set search_path = '' as $$
  update private.planbox_asks set status = '취소' where user_id = auth.uid() and status = '대기' $$;
/* 1회용 번호로 열기. 같은 사람의 시도는 한 번에 하나씩 세고, 틀린 것도 남게 오류로 되돌리지 않는다 */
create or replace function public.planbox_open(p_code text) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); f private.secure_fail; a private.planbox_asks;
begin
  if not private.planbox_person() then raise exception '열 수 없는 계정입니다.' using errcode = '42501'; end if;
  if private.secure_session() is null then raise exception '다시 로그인한 뒤 열어 주세요.' using errcode = '42501'; end if;
  insert into private.secure_fail (user_id) values (me) on conflict do nothing;
  select * into f from private.secure_fail where user_id = me for update;
  if f.wait_until > now() then return; end if;
  select * into a from private.planbox_asks where user_id = me and status = '승인' and code_hash is not null and code_until > now() order by decided_at desc limit 1 for update;
  if a.id is null then raise exception '쓸 수 있는 비밀번호가 없습니다. 열람을 다시 신청해 주세요.'; end if;
  if extensions.crypt(regexp_replace(coalesce(p_code, ''), '\D', '', 'g'), a.code_hash) = a.code_hash then
    update private.planbox_asks set code_hash = null, used_at = now(), session_id = private.secure_session(), open_until = now() + interval '1 hour' where id = a.id;
    update private.secure_fail set n = 0, wait_until = null where user_id = me;
    perform private.planbox_note_log('비밀번호로 열기');
  else
    update private.secure_fail set n = case when f.n >= 4 then 0 else f.n + 1 end, wait_until = case when f.n >= 4 then now() + interval '15 minutes' end where user_id = me;
    perform private.planbox_note_log('비밀번호 틀림');
  end if;
end $$;
create or replace function public.planbox_docs() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v uuid := private.planbox_need();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'n', case when g.source_path = private.planbox_source(d.id) then g.n end) order by d.group_sort nulls first, d.title)
    from private.planbox_asks a join public.company_docs d on d.id = any (a.docs) left join private.planbox_pages g on g.doc_id = d.id where a.id = v and private.planbox_locked(d.id)), '[]');
end $$;
/* 보기: 기록을 남긴 뒤에만 그림 자리를 알려 준다 (보관함 규칙이 이 기록을 확인) */
create or replace function public.planbox_view(p_doc uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := private.planbox_need(); r record;
begin
  select d.title, g.dir, g.n, g.ratio, g.source_path = private.planbox_source(d.id) fresh into r from private.planbox_asks a join public.company_docs d on d.id = p_doc left join private.planbox_pages g on g.doc_id = d.id
   where a.id = v and p_doc = any (a.docs) and private.planbox_locked(d.id);
  if r.title is null then raise exception '승인받은 자료가 아닙니다.' using errcode = '42501'; end if;
  if r.fresh is not true then raise exception '승인한 뒤에 파일이 바뀌었습니다. 대표에게 다시 승인을 부탁해 주세요.'; end if;
  perform private.planbox_note_log('보기', r.title, r.dir::text);
  return jsonb_build_object('dir', r.dir, 'n', r.n, 'ratio', r.ratio);
end $$;
/* 보는 중 누른 캡처 · 인쇄 키 (화면이 알 수 있는 것만) */
create or replace function public.planbox_note(p_what text, p_doc uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := private.planbox_need(); t text;
begin
  if p_what is null or p_what not in ('캡처 키 누름', '인쇄 누름') then raise exception '모르는 일입니다.'; end if;
  select d.title into t from private.planbox_asks a join public.company_docs d on d.id = p_doc where a.id = v and p_doc = any (a.docs);
  if t is null or exists (select 1 from private.secure_log l where l.user_id = auth.uid() and l.what = p_what and l.at > now() - interval '10 seconds') then return; end if;
  perform private.planbox_note_log(p_what, t);
end $$;

/* 아래는 관리자만 */
create or replace function public.planbox_asks() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.planbox_boss();
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'user_id', a.user_id, 'reason', a.reason, 'at', a.at, 'status', a.status, 'docs', a.docs, 'decided_at', a.decided_at,
    'code_until', case when a.status = '승인' and a.code_hash is not null and a.code_until > now() then a.code_until end, 'used_at', a.used_at,
    'left', case when a.status = '승인' and a.open_until > now() then ceil(extract(epoch from a.open_until - now()))::int else 0 end) order by a.status = '대기' desc, a.at desc)
    from (select * from private.planbox_asks where status <> '취소' order by status = '대기' desc, at desc limit 40) a), '[]');
end $$;
/* 승인(열 자료를 골라) · 돌려보내기 · 새 번호. 번호는 이때 한 번만 돌려주고 저장하지 않는다 */
create or replace function public.planbox_decide(p_id uuid, p_ok boolean, p_docs uuid[] default '{}') returns text language plpgsql security definer set search_path = '' as $$
declare a private.planbox_asks; who text; code text; b bytea;
begin
  perform private.planbox_boss();
  select * into a from private.planbox_asks where id = p_id for update;
  if a.id is null or not (a.status = '대기' or (p_ok and a.status = '승인')) then raise exception '이미 끝난 신청입니다.'; end if;
  select name into who from public.profiles where id = a.user_id and active and not coalesce(is_agent, false);
  if who is null then raise exception '승인할 수 없는 계정입니다.'; end if;
  if not coalesce(p_ok, false) then
    update private.planbox_asks set status = '거절', decided_by = auth.uid(), decided_at = now() where id = p_id;
    perform private.planbox_note_log('신청 돌려보냄', who);
    insert into public.notifications (user_id, kind, title, body, link) values (a.user_id, '승인', '사업계획서 열람 신청이 돌아왔습니다', '필요하면 이유를 더 적어 다시 신청해 주세요.', '/company?plan=open');
    return null;
  end if;
  if coalesce(cardinality(p_docs), 0) = 0 then raise exception '열어 줄 자료를 골라 주세요.'; end if;
  if exists (select 1 from unnest(p_docs) x(id) where not private.planbox_locked(x.id) or not exists (select 1 from private.planbox_pages g where g.doc_id = x.id and g.source_path = private.planbox_source(x.id)))
    then raise exception '보여 줄 그림이 아직 없는 자료가 있습니다. 다시 눌러 주세요.'; end if;
  b := extensions.gen_random_bytes(6);
  code := lpad((((get_byte(b, 0)::bigint << 40) + (get_byte(b, 1)::bigint << 32) + (get_byte(b, 2)::bigint << 24) + (get_byte(b, 3)::bigint << 16) + (get_byte(b, 4)::bigint << 8) + get_byte(b, 5)) % 100000000)::text, 8, '0');
  update private.planbox_asks set status = '거둠', code_hash = null, open_until = null where user_id = a.user_id and status = '승인' and id <> p_id;
  update private.planbox_asks set status = '승인', docs = p_docs, decided_by = auth.uid(), decided_at = now(), code_hash = extensions.crypt(code, extensions.gen_salt('bf', 8)),
    code_until = now() + interval '24 hours', used_at = null, session_id = null, open_until = null where id = p_id;
  delete from private.secure_fail where user_id = a.user_id;
  perform private.planbox_note_log('열람 승인', who);
  insert into public.notifications (user_id, kind, title, body, link) values (a.user_id, '승인', '사업계획서 열람이 승인되었습니다', '대표에게 1회용 비밀번호를 받아 24시간 안에 열어 주세요.', '/company?plan=open');
  return code;
end $$;
create or replace function public.planbox_revoke(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform private.planbox_boss();
  update private.planbox_asks set status = '거둠', code_hash = null, open_until = null where id = p_id and status = '승인' returning user_id into v;
  if v is not null then perform private.planbox_note_log('승인 거둠', (select name from public.profiles where id = v)); end if;
end $$;
create or replace function public.planbox_log(p_before bigint default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.planbox_boss();
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'at', l.at, 'user_id', l.user_id, 'what', l.what, 'title', l.title) order by l.id desc)
    from (select * from private.secure_log where p_before is null or id < p_before order by id desc limit 200) l), '[]');
end $$;
create or replace function public.planbox_pages() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform private.planbox_boss(); return coalesce((select jsonb_agg(jsonb_build_object('doc_id', doc_id, 'source_path', source_path)) from private.planbox_pages), '[]'); end $$;
create or replace function public.planbox_pages_save(p_doc uuid, p_source text, p_dir uuid, p_n int, p_ratio real) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.planbox_boss();
  if private.planbox_source(p_doc) is distinct from p_source or not private.planbox_locked(p_doc) then raise exception '그리는 사이에 파일이 바뀌었습니다. 다시 눌러 주세요.'; end if;
  if (select count(*) from storage.objects where bucket_id = 'secure-files' and name ~ ('^pages/' || p_dir || '/[0-9]+\.jpg$')) <> p_n then raise exception '그림을 다 올리지 못했습니다. 다시 눌러 주세요.'; end if;
  insert into private.planbox_pages (doc_id, source_path, dir, n, ratio) values (p_doc, p_source, p_dir, p_n, p_ratio)
    on conflict (doc_id) do update set source_path = excluded.source_path, dir = excluded.dir, n = excluded.n, ratio = excluded.ratio, made_at = now();
end $$;
/* 쓰지 않는 그림(파일이 바뀌었거나 자료를 지움 · 올리다 만 것) — 관리자 화면이 치운다 */
create or replace function public.planbox_pages_stale() returns setof text language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.planbox_boss();
  return query select o.name from storage.objects o where o.bucket_id = 'secure-files' and o.name like 'pages/%' and o.created_at < now() - interval '1 hour'
    and not exists (select 1 from private.planbox_pages g where g.dir::text = split_part(o.name, '/', 2) and g.source_path = private.planbox_source(g.doc_id) and private.planbox_locked(g.doc_id)) limit 900;
end $$;
create or replace function public.planbox_news() returns text language sql stable security definer set search_path = '' as $$
  select n.text from private.planbox_news n where (select public.is_active_member()) $$;
create or replace function public.planbox_news_save(p_text text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.planbox_boss();
  if coalesce(p_text, '') !~ '^WKLY_SCHEDULE_V1:[A-Za-z0-9+/=]+$' or length(p_text) > 2000000 then raise exception '일정 글이 아닙니다.'; end if;
  insert into private.planbox_news (text) values (p_text) on conflict (one) do update set text = excluded.text, at = now() where private.planbox_news.text <> excluded.text;
end $$;

/* 보관함: 그림만 둔다. 올리고 치우는 것은 관리자, 팀원은 열린 기기에서 보기 기록을 남긴 자료의 지금 그림만 */
create or replace function private.planbox_page_read(p_name text) returns boolean language sql stable security definer set search_path = '' as $$
  select private.secure_plain_op() and p_name like 'pages/%' and (private.secure_owner() or exists (
    select 1 from private.planbox_asks a join private.planbox_pages g on g.doc_id = any (a.docs)
     where a.id = private.planbox_live() and g.dir::text = split_part(p_name, '/', 2) and g.source_path = private.planbox_source(g.doc_id) and private.planbox_locked(g.doc_id)
       and exists (select 1 from private.secure_log l where l.user_id = a.user_id and l.path = g.dir::text and l.session_id = a.session_id and l.at >= a.used_at))) $$;
create or replace function private.planbox_page_keep(p_name text) returns boolean language sql stable security definer set search_path = '' as $$
  select private.secure_plain_op() and private.secure_owner() and p_name ~ '^pages/[0-9a-f-]{36}/[0-9]{1,3}\.jpg$' $$;
drop policy if exists planbox_files_read on storage.objects;
drop policy if exists planbox_files_insert on storage.objects;
drop policy if exists planbox_files_delete on storage.objects;
create policy planbox_files_read on storage.objects for select to authenticated using (bucket_id = 'secure-files' and private.planbox_page_read(name));
create policy planbox_files_insert on storage.objects for insert to authenticated with check (bucket_id = 'secure-files' and private.planbox_page_keep(name));
create policy planbox_files_delete on storage.objects for delete to authenticated using (bucket_id = 'secure-files' and private.planbox_page_keep(name));

do $$ declare f record; begin
  for f in select p.oid::regprocedure::text s, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private') and p.proname ~ '^planbox_' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.nspname = 'public' or f.s ~ 'planbox_(has|locked|file|page_read|page_keep)\(' then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop;
end $$;

-- '나를 기다리는 것'에 열람 신청 한 줄 (본문은 20261231239000 그대로 · 관리자 칸에 planask 만 더함)
create or replace function private.waiting_rows(p_user uuid)
returns table (k text, ref text, title text, who text, project text, at timestamptz, due timestamptz, link text, n integer)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_admin boolean;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_desk uuid;
begin
  select p.role = 'admin' into v_admin from public.profiles p where p.id = p_user and p.active and not p.is_agent;
  if v_admin is null then return; end if;

  if v_admin then
    return query
      select 'leave'::text, l.id::text,
             l.kind || ' ' || to_char(l.start_date, 'MM.DD') || case when l.end_date > l.start_date then ' ~ ' || to_char(l.end_date, 'MM.DD') else '' end,
             coalesce(p.name, '팀원'), null::text, l.created_at, (l.start_date + time '09:00') at time zone 'Asia/Seoul', '/team?tab=leave'::text, 1
        from public.leave_records l left join public.profiles p on p.id = l.profile_id
       where l.status = '신청' and l.profile_id is distinct from p_user;
    return query
      select 'plan'::text, w.id::text, w.kind || ' ' || to_char(w.day, 'MM.DD'), coalesce(p.name, '팀원'), nullif(btrim(w.place), ''),
             w.created_at, (w.day + time '09:00') at time zone 'Asia/Seoul', '/team?tab=attendance'::text, 1
        from public.work_plans w left join public.profiles p on p.id = w.user_id
       where w.status = '대기' and w.user_id is distinct from p_user and w.day >= v_today - 31;
    -- 돈이 나가는 광고는 대표만 승인. 지난 주 묶음은 더 볼 것이 없음
    return query
      select 'ad'::text, a.id::text, a.title, '광고'::text, null::text, a.created_at, null::timestamptz, '/review?s=ads'::text, 1
        from public.ad_plans a where a.status = '승인 대기'
      union all
      select 'ad', b.id::text, to_char(b.week_on, 'MM.DD') || ' 주 광고 소재', '광고', null, b.created_at, null, '/review?s=ads', 1
        from public.ad_batches b where b.status = '승인 대기' and b.week_on + 7 > v_today;
    return query
      select 'pay'::text, 'out'::text, '낼 돈'::text, null::text, null::text, min(y.created_at), (min(y.due_date) + time '18:00') at time zone 'Asia/Seoul',
             '/projects?view=payments&dir=지급&st=open'::text, count(*)::integer
        from public.payments y where y.direction = '지급' and not coalesce(y.is_estimate, false) and y.status in ('예정', '청구', '대기') and y.due_date <= v_today
      having count(*) > 0;
    return query
      select 'planask'::text, a.id::text, '사업계획서 열람'::text, coalesce(p.name, '팀원'), null::text, a.at, null::timestamptz, '/company?plan=asks'::text, 1
        from private.planbox_asks a left join public.profiles p on p.id = a.user_id where a.status = '대기';
  end if;

  -- 홈페이지 문의: 웹 문의함의 '바로 응대'와 같은 규칙 (lib/inquiryThreads.ts inquiryGroup). 2주가 넘은 것은 한 줄로
  --  받는 사람은 문의 알림과 같음: 담당 → 고객 상담 담당(app_settings inquiry_owner) → 관리자
  select p.id into v_desk from public.app_settings s join public.profiles p on p.id::text = trim(both '"' from s.value::text)
   where s.key = 'inquiry_owner' and p.active and not coalesce(p.is_agent, false);
  return query
    with q as (
      select w.id, coalesce(nullif(btrim(w.brand), ''), nullif(btrim(w.title), ''), '홈페이지 문의') as name, w.category, w.site_name,
             case when t.state = '우리 답 필요' then coalesce(t.last_in_at, w.submitted_at, w.received_at) else coalesce(w.submitted_at, w.received_at) end as came
        from public.web_inquiries w
        left join private.sales_inquiry_threads t on t.inquiry_id = w.id
        left join public.profiles o on o.id = w.assignee and o.active and not o.is_agent
       where not coalesce(w.is_test, false) and coalesce(w.status, '신규') <> '제외'
         and (t.state = '우리 답 필요' or (w.kind = '문의' and case when t.state is null then coalesce(w.status, '신규') = '신규' else t.state = '미응대' and coalesce(w.status, '신규') in ('신규', '확인') end))
         and case when coalesce(o.id, v_desk) is null then v_admin else coalesce(o.id, v_desk) = p_user end
    )
    select 'inquiry'::text, q.id::text, q.name, nullif(btrim(q.category), ''), q.site_name, q.came, null::timestamptz, '/sales?inquiry=' || q.id, 1
      from q where q.came >= now() - interval '14 days'
    union all
    select 'inquiry_old', 'old', '2주 넘은 문의', null, null, min(q.came), null, '/sales', count(*)::integer
      from q where q.came < now() - interval '14 days' or q.came is null having count(*) > 0;

  -- 프로젝트 메일: 마지막 말이 상대인 대화 (최근 30일). 인트라넷에서 보낸 사람 → 프로젝트 담당 → 관리자
  return query
    with last as (
      select distinct on (m.thread_id) m.id, m.thread_id, m.from_name, m.from_addr, m.subject, m.snippet, m.sent_at, m.labels, m.project_ids
        from public.mail_index m
       where m.sent_at > now() - interval '30 days' and m.thread_id is not null and not (coalesce(m.labels, '{}') && array['DRAFT', 'SPAM', 'TRASH'])
       order by m.thread_id, m.sent_at desc, m.id desc
    )
    select 'mail'::text, l.id::text, coalesce(nullif(btrim(l.subject), ''), '(제목 없음)'),
           coalesce(nullif(btrim(l.from_name), ''), split_part(l.from_addr, '@', 1)), pj.name, l.sent_at, null::timestamptz, '/projects?id=' || pj.id, 1
      from last l
      cross join lateral (
        select x.id, x.name, x.owner_id from public.projects x
         where x.id = any (l.project_ids) and x.status in ('문의', '제안 · 견적', '견적 제출', '진행')
         order by (x.owner_id = p_user) desc nulls last, x.created_at desc limit 1) pj
      left join public.profiles s on s.id = private.mail_reply_owner(l.id) and s.active and not s.is_agent
      left join public.profiles o on o.id = pj.owner_id and o.active and not o.is_agent
     where not ('SENT' = any (coalesce(l.labels, '{}'))) and not private.mail_own(lower(btrim(coalesce(l.from_addr, ''))))
       and coalesce(l.from_addr, '') !~* '^(no-?reply|donotreply|notifications?|mailer-daemon|postmaster)@'
       and coalesce(l.snippet, '') !~ 'Gmail을 통해 반응했습니다'
       and case when coalesce(s.id, o.id) is null then v_admin else coalesce(s.id, o.id) = p_user end
       -- 문의 답장은 위에서 이미 셈 (응대 완료로 적은 뒤나 리포트 신청에서 이어진 대화는 위에 없으니 여기서)
       and not exists (select 1 from private.sales_inquiry_threads q left join public.web_inquiries w on w.id = q.inquiry_id
         where q.thread_id = l.thread_id and (q.state is distinct from '미응대' or (w.kind = '문의' and coalesce(w.status, '신규') in ('신규', '확인'))))
       -- 방금 인트라넷에서 답장한 것 (메일 목록에는 10분 안에 들어옴)
       and not exists (select 1 from public.mail_outbox r where r.status in ('보내는 중', '보냄', '확인 필요') and r.asked_at > l.sent_at and (r.reply_mail = l.id or r.gmail_thread = l.thread_id))
       and not exists (select 1 from private.waiting_done d where d.k = 'mail' and d.ref = l.id::text);

  -- 내가 보냈는데 갔는지 모르거나 못 간 메일 (못 간 뒤 고치다 만 것도 · asked_at 은 '보내기'를 누른 것에만 있음)
  return query
    select 'sent'::text, m.id::text, coalesce(nullif(btrim(m.subject), ''), '(제목 없음)'),
           case when m.status in ('보내지 못함', '작성 중') then '보내지 못함' else '확인 필요' end, pj.name, coalesce(m.asked_at, m.updated_at), null::timestamptz,
           case when m.project_id is not null then '/projects?id=' || m.project_id else '/my' end || case when m.project_id is null then '?' else '&' end || 'mail=' || m.id, 1
      from public.mail_outbox m left join public.projects pj on pj.id = m.project_id
     where m.author_id = p_user and (m.status in ('확인 필요', '보내지 못함') or (m.status = '작성 중' and m.asked_at is not null) or (m.status = '보내는 중' and m.asked_at < now() - interval '10 minutes'));

  -- 대표가 고칠 것을 적어 돌려준 문서
  return query
    select 'fix'::text, t.id::text, regexp_replace(t.title, '^\[고칠 것\] ', ''), c.name, pj.name, t.created_at, (t.due_date + time '18:00') at time zone 'Asia/Seoul',
           '/projects?view=tasks&task=' || t.id, 1
      from public.tasks t left join public.profiles c on c.id = t.created_by left join public.projects pj on pj.id = t.project_id
     where t.assignee_id = p_user and t.origin_ref like 'docfix:%' and t.status <> '완료';

  -- 제출 마감: 사흘 안이고 '제출' 할 일이 아직 안 끝난 것
  return query
    select 'bid'::text, b.project_id::text, '제출 마감'::text, nullif(btrim(b.place), ''), pj.name, b.created_at, b.due_at, '/projects?id=' || b.project_id, 1
      from public.project_bids b
      join public.projects pj on pj.id = b.project_id
      join public.tasks t on t.origin_ref = 'bid:' || b.project_id || ':submit' and t.status <> '완료'
      left join public.profiles ta on ta.id = t.assignee_id and ta.active and not ta.is_agent
      left join public.profiles bo on bo.id = b.owner_id and bo.active and not bo.is_agent
     where case when coalesce(ta.id, bo.id) is null then v_admin else coalesce(ta.id, bo.id) = p_user end and b.due_at < now() + interval '3 days' and b.due_at > now() - interval '7 days';

  -- 외부 협업방: 마지막 글이 손님 것. 마지막에 답한 팀원 → 방을 만든 사람 → 관리자
  return query
    select 'guest'::text, g.id::text, left(coalesce(nullif(btrim(regexp_replace(g.body, '\s+', ' ', 'g')), ''), '파일을 보냈습니다'), 80),
           coalesce(gu.name, '손님'), r.title, g.created_at, null::timestamptz, '/projects?id=' || r.project_id || '&collab=' || r.id, 1
      from public.collab_rooms r
      cross join lateral (select m.* from public.collab_messages m where m.room_id = r.id and m.deleted_at is null order by m.id desc limit 1) g
      left join public.collab_guests gu on gu.id = g.guest_id
      left join lateral (
        select p.id from public.collab_messages m join public.profiles p on p.id = m.user_id and p.active and not p.is_agent
         where m.room_id = r.id and m.deleted_at is null order by m.id desc limit 1) a on true
      left join public.profiles c on c.id = r.created_by and c.active and not c.is_agent
     where r.closed_at is null and g.guest_id is not null
       and case when coalesce(a.id, c.id) is null then v_admin else coalesce(a.id, c.id) = p_user end
       and not exists (select 1 from private.waiting_done d where d.k = 'guest' and d.ref = g.id::text);

  -- 보낸 견적 · 제안서: 닷새가 지나도 답이 없는 것 (private.quote_rows). 보낸 사람 → 프로젝트 담당 → 관리자 · 45일이 지나면 프로젝트 화면에만
  return query
    select 'quote'::text, q.project_id::text, '보낸 ' || q.kind, q.who, pj.name, q.last_at, null::timestamptz,
           '/projects?id=' || q.project_id || coalesce('&re=' || q.mail_id, ''), 1
      from private.quote_rows() q
      join public.projects pj on pj.id = q.project_id
      left join public.profiles s on s.id = q.author and s.active and not s.is_agent
      left join public.profiles o on o.id = pj.owner_id and o.active and not o.is_agent
     where not q.answered and pj.deal_result is null and q.last_at < now() - interval '5 days' and q.last_at > now() - interval '45 days'
       and case when coalesce(s.id, o.id) is null then v_admin else coalesce(s.id, o.id) = p_user end
       -- '기다리기'는 이레 뒤에 다시 올라옴
       and not exists (select 1 from private.waiting_done d where d.k = 'quote' and d.ref = q.project_id::text and d.at > now() - interval '7 days');

  -- 마감: 끝난 프로젝트의 마감 확인 (lib/closeout.ts closeoutDue 와 같은 규칙). 담당 → 관리자 · 완료는 한 줄로 묶음
  return query
    with c as (
      select j.id, j.name, j.status, j.end_date, j.created_at from public.projects j
        left join public.profiles o on o.id = j.owner_id and o.active and not o.is_agent
       where j.closeout_at is null and coalesce(j.code, '') !~ '^[A-Z]{2}0000$'
         and (j.status = '완료' or (j.status = '진행' and j.end_date < v_today))
         and case when o.id is null then v_admin else o.id = p_user end)
    select 'close'::text, 'done'::text, '마감할 프로젝트'::text, null::text, case when count(*) = 1 then min(c.name) end,
           min(coalesce((c.end_date + time '18:00') at time zone 'Asia/Seoul', c.created_at)), null::timestamptz,
           case when count(*) = 1 then '/projects?id=' || min(c.id::text) else '/projects?view=archive&open=1' end, count(*)::integer
      from c where c.status = '완료' having count(*) > 0
    union all
    select 'close', c.id::text, '종료일이 지났습니다', null, c.name, (c.end_date + time '18:00') at time zone 'Asia/Seoul', null, '/projects?id=' || c.id, 1
      from c where c.status = '진행';
end $$;
revoke all on function private.waiting_rows(uuid) from public, anon, authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('secure-docs', '협업·자료', 'PC', '관리자', '사업계획서 폴더가 승인받은 직원에게만 1회용 비밀번호로 열리는지',
   E'직원 계정으로 회사 자료실의 사업계획서 폴더에서 ''열람 신청''을 누릅니다.\n대표 계정으로 ''열람 신청''을 열어 자료를 고르고 승인합니다.\n보이는 비밀번호를 직원 화면에 넣고 ''보기''를 누릅니다.\n같은 비밀번호를 한 번 더 넣어 봅니다.',
   '직원 화면에 내려받기 · 공유가 없고 이름이 비치는 쪽 그림만 보입니다. 두 번째에는 열리지 않고, 대표의 ''열람 기록''에 본 시각이 남습니다.', '/company', '2027-01-02', 1106)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';

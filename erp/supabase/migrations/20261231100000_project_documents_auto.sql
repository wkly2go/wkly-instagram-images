-- 견적 · 계약 · 제안 차수 기록(project_documents)을 올리면 저절로 (2026-12-31)
--  - 화면에서 올린 파일('올림')과 프로젝트 드라이브 폴더에 바로 넣은 파일('드라이브')이 제목 · 차수까지 한 줄로 남음 · 사람은 상태와 금액만 확인
--  - 이 표는 바깥 자동화도 채움(source 가 빈 줄 · 제목과 금액이 더 자세함) → 그 줄이 들어오면 저절로 만든 줄은 자리를 내줌 (두 번 보이지 않게)
--  - 파일 이름을 바꾸거나 드라이브 파일을 옮기지 않음 · 알림 없음
alter table public.project_documents
  add column if not exists source text check (source in ('올림', '드라이브')),
  add column if not exists file_name text check (char_length(file_name) <= 400),
  add column if not exists amount_read bigint check (amount_read >= 0),
  add column if not exists title_by_hand boolean not null default false;
comment on column public.project_documents.source is '저절로 만든 줄: 올림(화면) · 드라이브(폴더에 바로 넣음) · 비어 있으면 바깥 자동화가 넣은 줄';
comment on column public.project_documents.amount_read is '파일에서 읽은 합계 (사람이 확인하면 amount_supply 로)';
comment on column public.project_documents.title_by_hand is '사람이 정한 제목 — 바깥 자동화의 줄이 들어와도 이 제목을 이어 씀';
alter table public.project_documents drop constraint if exists project_documents_kind_check;
alter table public.project_documents add constraint project_documents_kind_check check (kind in ('견적서', '계약서', '제안서'));
create unique index if not exists project_documents_auto_drive_key on public.project_documents (drive_id) where source is not null;
create index if not exists project_documents_drive_idx on public.project_documents (drive_id);
update public.project_documents d set file_name = left(i.name, 400) from public.drive_index i where i.id = d.drive_id and d.file_name is null;

-- 같은 문서인지 보는 열쇠 — supabase/functions/drive-upload/docVersion.ts docKey 와 같은 규칙 (시험이 견줌)
create or replace function private.project_doc_key(p text) returns text language sql immutable set search_path = '' as $$
  select coalesce(
    nullif(regexp_replace(regexp_replace(v, '아트리어|더위클리|견적서|견적|계약서|제안서|최종', '', 'g'), '[^0-9a-z가-힣]', '', 'g'), ''),
    nullif(regexp_replace(v, '[^0-9a-z가-힣]', '', 'g'), ''),
    regexp_replace(v, '\s', '', 'g'))
  from (select lower(normalize(p, NFC)) v) s
$$;
create or replace function private.project_doc_stem(p text) returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(btrim(normalize(p, NFC)), '\.[A-Za-z][A-Za-z0-9]{1,4}$', ''))
$$;
create or replace function private.project_doc_ext(p text) returns text language sql immutable set search_path = '' as $$
  select lower(substring(btrim(p) from '\.([A-Za-z][A-Za-z0-9]{1,4})$'))
$$;
-- 파일 이름에서 이름표 · 연번 · 날짜 · 차수 글을 뺀 열쇠: 제목을 다듬어 적은 문서(바깥 자동화 · 사람이 이름을 고친 것)의 다음 차수가 같은 제목으로 이어지게
--  날짜 뒤에 남은 말(가구 · 전기 · A동)은 다른 문서라는 뜻이라 열쇠에 남김 · 회사 이름과 종류 낱말뿐이면 쓰지 않음(null)
create or replace function private.project_doc_name_key(p text) returns text language sql immutable set search_path = '' as $$
  select nullif(regexp_replace(regexp_replace(lower(regexp_replace(s, '[\s_-]*20\d{6}.*$', '') || ' ' ||
      regexp_replace(regexp_replace(coalesce(substring(s from '20\d{6}(.*)$'), ''), '^(_\d{1,4}|\s?\(\d{1,3}\)|-\d{1,2})(?!\d)', ''),
        '([\s_\-(·]*(\d{1,2}차(\s?수정)?|수정[본안]?\s?\d{0,2}|최종[본안]?|[vV](er)?\.?\s?\d{1,2}(\.\d)?|날인본?|서명본?|직인본?|\(\d{1,2}(?=\)))[\s)]*)+$', '')),
    '아트리어|더위클리|견적서|견적|계약서|제안서|최종', '', 'g'), '[^0-9a-z가-힣]', '', 'g'), '')
  from (select regexp_replace(regexp_replace(private.project_doc_stem(p), '^\s*\[[^]]*\](?=[\s_]*(AR|TW|RS)\d{4})', ''), '(AR|TW|RS)\d{4}(-\d{1,3})?', '', 'g') s) x
$$;
-- 이름과 형식이 같은 두 파일이 같은 내용(사본)인지: 크기를 둘 다 알면 크기로, 모르면 문서 날짜로 — 화면 submitDocs.ts sameFile 과 같은 규칙
create or replace function private.project_doc_copy(p_a text, p_b text, p_same_day boolean) returns boolean language sql stable set search_path = '' as $$
  select coalesce((select a.size = b.size from public.drive_index a, public.drive_index b where a.id = p_a and b.id = p_b), p_same_day, false)
$$;

-- 묶음(프로젝트 · 종류 · 같은 문서)의 최신 표시 — 화면 submitDocs.ts newestFirst 와 같은 순서 (시험이 견줌) · 폐기는 맨 뒤
--  날짜 → 파일 때(created_at) · 같은 꼴의 차수(20261221_16 과 20261221_9 · 3차와 2차)끼리는 숫자 — 날짜가 든 이름 뒤에 온 '수정' · '2차'가 밀리지 않게
--  숫자가 큰 차수를 먼저 넣은 때도 순서가 하나로 정해지게, 차수의 때는 '그 숫자까지 가운데 가장 늦은 때'로 봄
create or replace function private.project_doc_latest(p_project uuid, p_kind text, p_title text) returns void language sql set search_path = '' as $$
  with x as (
    select id, status, doc_date, created_at, coalesce(substring(version from '^20\d{6}'), substring(version from '^\d{1,2}(차)')) form,
      (select array_agg(m[1]::numeric order by i) from regexp_matches(version, '\d+', 'g') with ordinality r(m, i)) no
      from public.project_documents where project_id = p_project and kind = p_kind and private.project_doc_key(title) = private.project_doc_key(p_title)
  ), y as (
    select *, case when form is null then created_at else max(created_at) over (partition by doc_date, form order by no) end at from x
  )
  update public.project_documents d set is_latest = (o.n = 1)
    from (select id, row_number() over (order by status = '폐기', doc_date desc, at desc, case when form is not null then no end desc nulls last, created_at desc, id) n from y) o
   where o.id = d.id and d.is_latest is distinct from (o.n = 1)
$$;

create or replace function public.project_document_add(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_project uuid := (p->>'project_id')::uuid;
  v_kind text := p->>'kind';
  v_title text := left(btrim(coalesce(p->>'title', '')), 200);
  v_version text := nullif(left(btrim(coalesce(p->>'version', '')), 40), '');
  v_drive text := nullif(p->>'drive_id', '');
  v_file text := nullif(left(btrim(coalesce(p->>'file_name', '')), 400), '');
  v_read bigint := (p->>'amount_read')::bigint;
  v_source text := coalesce(nullif(p->>'source', ''), case when (select auth.uid()) is null then '드라이브' else '올림' end);
  v_key text := coalesce(nullif(p->>'key', ''), private.project_doc_key(p->>'title'));
  v_name_key text := private.project_doc_name_key(p->>'file_name');
  v_ext text := private.project_doc_ext(v_file);
  v_stem text := private.project_doc_stem(v_file);
  v_hand boolean := false;
  v_day date := coalesce(nullif(p->>'doc_date', '')::date, (now() at time zone 'Asia/Seoul')::date);
  v_client uuid;
  r public.project_documents;
  v_id uuid;
begin
  if not coalesce((select public.is_active_member()), false) and coalesce((select auth.role()), '') <> 'service_role' then
    raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501';
  end if;
  select client_id into v_client from public.projects where id = v_project;
  if not found then raise exception '프로젝트를 찾지 못했습니다.' using errcode = 'P0002'; end if;
  -- 화면과 5분 동기화가 같은 파일을 함께 넣어도 한 줄만
  perform pg_advisory_xact_lock(hashtextextended('project_document_add', 0));

  if v_drive is not null then
    select * into r from public.project_documents where drive_id = v_drive order by source nulls first limit 1;
    if found then
      if r.project_id <> v_project then
        -- 바깥 자동화가 다른 프로젝트에 적은 줄은 그대로 두고 비워 돌려줌 (화면이 알림) · 저절로 만든 줄은 파일을 따라 옮김
        if r.source is null then return null; end if;
        update public.project_documents set project_id = v_project, client_id = v_client, title = coalesce((select o.title from public.project_documents o
            where o.project_id = v_project and o.kind = r.kind and private.project_doc_key(o.title) = private.project_doc_key(r.title) order by o.doc_date desc, o.created_at desc limit 1), title)
         where id = r.id returning title into v_title;
        perform private.project_doc_latest(r.project_id, r.kind, r.title);
        perform private.project_doc_latest(v_project, r.kind, v_title);
      end if;
      update public.project_documents set amount_read = coalesce(amount_read, v_read), file_name = coalesce(file_name, v_file)
       where id = r.id and ((amount_read is null and v_read is not null) or (file_name is null and v_file is not null));
      return r.id;
    end if;
  end if;

  -- 같은 문서의 앞 차수가 있으면 그 제목 그대로
  select * into r from public.project_documents
   where project_id = v_project and kind = v_kind
     and (private.project_doc_key(title) = v_key or private.project_doc_name_key(file_name) = v_name_key)
   order by (private.project_doc_key(title) = v_key) desc, doc_date desc, created_at desc limit 1;
  if found then v_title := r.title; v_hand := r.title_by_hand; end if;

  -- 같은 차수 = 파일 이름이 같거나, 제목과 차수 글이 같음 (한쪽 이름에만 연번이 든 것) — 화면 submitDocs.ts rowFinder 와 같은 규칙
  -- 형식까지 같은 파일: 내용이 같은 사본이면 그 줄, 고친 파일이면 새 줄 (앞 줄의 파일 · 상태 · 금액은 그대로)
  select * into r from public.project_documents d
   where project_id = v_project and kind = v_kind
     and (private.project_doc_stem(file_name) = v_stem or (version = v_version and private.project_doc_key(title) = private.project_doc_key(v_title)))
     and private.project_doc_ext(file_name) is not distinct from v_ext
     and private.project_doc_copy(d.drive_id, v_drive, d.doc_date = v_day and v_source = '드라이브') and coalesce(d.amount_read = v_read, true)
   order by source nulls first, created_at limit 1;
  if found then
    update public.project_documents set amount_read = v_read where id = r.id and amount_read is null and v_read is not null;
    return r.id;
  end if;
  -- 형식만 다른 파일(PDF 와 PPT)은 문서 날짜가 같고 금액이 어긋나지 않을 때만 한 줄 (PDF 가 있으면 PDF 를 엶) · 아니면 고친 파일이라 새 줄
  select * into r from public.project_documents
   where project_id = v_project and kind = v_kind
     and (private.project_doc_stem(file_name) = v_stem or (version = v_version and private.project_doc_key(title) = private.project_doc_key(v_title)))
     and private.project_doc_ext(file_name) is distinct from v_ext
     and doc_date = v_day and coalesce(abs(coalesce(amount_read, amount_supply) - v_read) <= 10, true)
   order by coalesce(private.project_doc_stem(file_name) = v_stem, false) desc, created_at desc limit 1;
  if found then
    if r.source is not null and v_drive is not null and v_ext = 'pdf' then
      update public.project_documents set url = p->>'url', drive_id = v_drive, file_name = v_file, amount_read = coalesce(v_read, amount_read) where id = r.id;
    elsif r.amount_read is null and v_read is not null then
      update public.project_documents set amount_read = v_read where id = r.id;
    end if;
    return r.id;
  end if;

  -- created_at = 드라이브에 바로 넣은 파일은 그 파일이 고쳐진 때 (지난 자료를 나중에 적어도 앞뒤가 바뀌지 않게)
  insert into public.project_documents (project_id, client_id, kind, title, title_by_hand, version, doc_date, status, url, drive_id, file_name, amount_read, source, created_at)
  values (v_project, v_client, v_kind, v_title, v_hand, v_version, v_day, '초안', p->>'url', v_drive, v_file, v_read, v_source,
    least(clock_timestamp(), case when v_source = '드라이브' then (select modified_at from public.drive_index where id = v_drive) end))
  returning id into v_id;
  perform private.project_doc_latest(v_project, v_kind, v_title);
  return v_id;
end $$;
revoke all on function public.project_document_add(jsonb) from public, anon;
grant execute on function public.project_document_add(jsonb) to authenticated, service_role;

-- 제목 고치기 · 다른 문서에 합치기: 제목과 '최신' 표시를 한 번에 (폐기한 차수가 최신이 되지 않게) → 정한 제목
create or replace function public.project_document_rename(p_ids uuid[], p_title text) returns text language plpgsql security definer set search_path = '' as $$
declare
  v_title text := left(btrim(coalesce(p_title, '')), 200);
  r public.project_documents;
begin
  if not coalesce((select public.is_active_member()), false) then raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501'; end if;
  if v_title = '' then raise exception '문서 이름을 적어 주세요.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('project_document_add', 0));
  select * into r from public.project_documents where id = any(p_ids) limit 1;
  if not found then raise exception '문서를 찾지 못했습니다.' using errcode = 'P0002'; end if;
  v_title := coalesce((select title from public.project_documents where project_id = r.project_id and kind = r.kind and not id = any(p_ids)
    and private.project_doc_key(title) = private.project_doc_key(v_title) order by doc_date desc, created_at desc limit 1), v_title);
  update public.project_documents set title = v_title, title_by_hand = true where (id = any(p_ids) or private.project_doc_key(title) = private.project_doc_key(v_title)) and project_id = r.project_id and kind = r.kind;
  perform private.project_doc_latest(r.project_id, r.kind, v_title);
  return v_title;
end $$;
revoke all on function public.project_document_rename(uuid[], text) from public, anon;
grant execute on function public.project_document_rename(uuid[], text) to authenticated;

-- 바깥 자동화의 줄이 들어오면 같은 파일(사본 · 같은 날 같은 차수의 다른 형식 하나 포함)의 저절로 만든 줄은 지움 — 사람이 바꾼 상태와 금액은 옮겨 담음
--  제목은 한 문서에 하나: 사람이 정한 제목이나 이미 바깥 줄이 있는 묶음의 제목은 그대로 이어 쓰고, 아니면 남은 차수가 바깥 제목을 따라감
create or replace function private.project_document_replace() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r public.project_documents;
  v_hand text;
begin
  if new.file_name is null and new.drive_id is not null then
    select left(name, 400) into new.file_name from public.drive_index where id = new.drive_id;
  end if;
  select title into v_hand from public.project_documents where project_id = new.project_id and kind = new.kind and title_by_hand
    and (drive_id = new.drive_id or private.project_doc_stem(file_name) = private.project_doc_stem(new.file_name) or private.project_doc_name_key(file_name) = private.project_doc_name_key(new.file_name))
    order by coalesce(drive_id = new.drive_id, false) desc, doc_date desc, created_at desc limit 1;
  if v_hand is not null then new.title := v_hand; new.title_by_hand := true; end if;
  for r in delete from public.project_documents d where d.source is not null
      and (d.drive_id = new.drive_id or d.id in (select s.id from (
          select s.id, x.same_ext, private.project_doc_copy(s.drive_id, new.drive_id, s.doc_date = new.doc_date) copy, row_number() over (partition by x.same_ext order by s.created_at desc) n
          from public.project_documents s, lateral (select private.project_doc_ext(s.file_name) is not distinct from private.project_doc_ext(new.file_name) same_ext) x
          where s.source is not null and s.project_id = new.project_id and s.kind = new.kind and s.version is not distinct from new.version
            and private.project_doc_stem(s.file_name) = private.project_doc_stem(new.file_name)
            and (x.same_ext or (s.doc_date = new.doc_date and coalesce(abs(coalesce(s.amount_read, s.amount_supply) - coalesce(new.amount_supply, new.amount_read)) <= 10, true)))
        ) s where case when same_ext then copy else n = 1 end)) returning d.* loop
    if r.status <> '초안' and new.status = '초안' then new.status := r.status; end if;
    new.amount_supply := coalesce(new.amount_supply, r.amount_supply);
    new.amount_read := coalesce(new.amount_read, r.amount_read);
    new.note := coalesce(new.note, r.note);
    if v_hand is null and r.project_id = new.project_id and r.kind = new.kind then
      if exists (select 1 from public.project_documents where project_id = r.project_id and kind = r.kind and source is null and private.project_doc_key(title) = private.project_doc_key(r.title)) then
        new.title := r.title;
      else
        update public.project_documents set title = new.title where project_id = r.project_id and kind = r.kind and private.project_doc_key(title) = private.project_doc_key(r.title);
      end if;
    end if;
    perform private.project_doc_latest(r.project_id, r.kind, r.title);
  end loop;
  return new;
end $$;
drop trigger if exists project_documents_replace on public.project_documents;
create trigger project_documents_replace before insert on public.project_documents
  for each row when (new.source is null) execute function private.project_document_replace();
-- 바깥 줄이 들어온 뒤에도 '최신'은 묶음에 하나
create or replace function private.project_document_relatest() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.project_doc_latest(new.project_id, new.kind, new.title);
  return null;
end $$;
drop trigger if exists project_documents_relatest on public.project_documents;
create trigger project_documents_relatest after insert on public.project_documents
  for each row when (new.source is null) execute function private.project_document_relatest();
revoke all on function private.project_doc_key(text), private.project_doc_stem(text), private.project_doc_ext(text), private.project_doc_name_key(text), private.project_doc_copy(text, text, boolean),
  private.project_doc_latest(uuid, text, text), private.project_document_replace(), private.project_document_relatest() from public, anon, authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('drive-doc-version', '프로젝트', 'PC', '팀원', '드라이브에 넣은 견적서가 차수로 보이기',
   E'구글 드라이브에서 프로젝트 폴더의 01.협의자료 › 02.발신을 엽니다.\n이름에 우리 회사나 연번, 날짜가 든 견적서 PDF를 넣습니다.\n10분 뒤 인트라넷에서 그 프로젝트의 ''제출 · 계약 자료''를 엽니다.',
   '올린 견적서가 최종 견적서 칸에 날짜 차수와 함께 한 줄로 보입니다.', '/projects', '2026-12-31', 1400)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

notify pgrst, 'reload schema';

-- 2026-12-13 대표 '폰으로 촬영한 현장사진을 구글드라이브 현장사진폴더에 자동 저장' · '구글드라이브와 인트라넷은 무조건 연동'
--  휴대폰 촬영분이 프로젝트 드라이브 폴더(03.현장일보/01.현장사진/<YYMMDD>_현장사진)에 들어감.
--  - field_uploads.in_project: 프로젝트 폴더 안에 저장한 묶음 표시
--  - 그 묶음의 파일은 드라이브 색인(drive_index)에 '예전 파일'로 먼저 적어 둠 → 5분 동기화가 우리 팀이 찍은 사진을
--    '수신 자료'(수신방 바로가기)로 올리지 않게. 색인 쪽이 실패해도 올린 기록은 그대로 남김.
alter table public.field_uploads add column if not exists in_project boolean not null default false;

create or replace function public.field_upload_add(p jsonb)
 returns public.field_uploads
 language plpgsql
 set search_path to ''
as $function$
declare
  r public.field_uploads;
  v_files jsonb := coalesce(p->'files', '[]'::jsonb);
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다';
  end if;
  if coalesce(p->>'folder_id', '') = '' then
    raise exception '폴더가 없습니다';
  end if;
  if jsonb_typeof(v_files) <> 'array' then
    raise exception '파일 목록 형식이 아닙니다';
  end if;
  v_files := coalesce((
    select jsonb_agg(case when e ? 'by' then e else e || jsonb_build_object('by', auth.uid()) end)
    from jsonb_array_elements(v_files) e
  ), '[]'::jsonb);

  insert into public.field_uploads as f
    (shot_on, place, memo, project_id, folder_id, folder_url, files, file_count, uploaded_by, status, in_project)
  values (
    coalesce(nullif(p->>'shot_on', '')::date, (now() at time zone 'Asia/Seoul')::date),
    nullif(p->>'place', ''),
    nullif(p->>'memo', ''),
    nullif(p->>'project_id', '')::uuid,
    p->>'folder_id',
    coalesce(p->>'folder_url', ''),
    v_files,
    jsonb_array_length(v_files),
    auth.uid(),
    '새 자료',
    coalesce(p->>'in_project', '') = 'true'
  )
  on conflict (folder_id) do update set
    files = excluded.files,
    memo = coalesce(excluded.memo, f.memo),
    place = coalesce(excluded.place, f.place),
    project_id = coalesce(excluded.project_id, f.project_id),
    in_project = f.in_project or excluded.in_project,
    status = '새 자료',
    updated_at = now()
  returning * into r;

  return r;
end;
$function$;

create or replace function private.field_upload_index_old()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if new.in_project and new.project_id is not null then
    insert into public.drive_index as d (id, project_id, name, mime_type, parent_id, size, synced_at, first_seen_at)
    select e->>'id', new.project_id, coalesce(nullif(e->>'name', ''), '사진'), nullif(e->>'mime', ''), new.folder_id,
           case when e->>'size' ~ '^\d+$' then (e->>'size')::bigint end, now(), '2000-01-01T00:00:00Z'::timestamptz
    from jsonb_array_elements(coalesce(new.files, '[]'::jsonb)) e
    where coalesce(e->>'id', '') ~ '^[A-Za-z0-9_-]{10,}$'
    on conflict (id) do update set first_seen_at = excluded.first_seen_at
      where d.first_seen_at > '2000-01-02T00:00:00Z'::timestamptz;
  end if;
  return null;
exception when others then
  return null;
end;
$function$;

revoke all on function private.field_upload_index_old() from public, anon, authenticated;

create or replace trigger field_uploads_index_old
  after insert or update of files on public.field_uploads
  for each row execute function private.field_upload_index_old();

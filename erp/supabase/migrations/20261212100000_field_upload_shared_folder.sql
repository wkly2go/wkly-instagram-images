-- 현장 사진 · 같은 날 같은 폴더는 여러 사람이 함께 올리는 한 묶음(2026-12-12 대표 '두명이 같이 자료를 업로드할 수 있도록')
-- 폴더마다 기록 한 줄 · 파일마다 올린 사람(by) · 덧붙이기는 DB 한 문장이라 동시에 올려도 빠지지 않음.
-- 예전 화면(아직 '업데이트'를 안 누른 휴대폰)은 그 줄을 읽고 파일 목록을 통째로 다시 쓰는데,
-- 트리거가 '앞의 파일 + 새 파일'로 합치고 새 파일에 올린 사람을 붙여 둠 → 예전 화면이어도 빠지지 않음.

create unique index if not exists field_uploads_folder_one on public.field_uploads (folder_id);

create or replace function public.field_upload_add(p jsonb)
returns public.field_uploads
language plpgsql
set search_path = ''
as $$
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
  -- 파일마다 올린 사람
  v_files := coalesce((
    select jsonb_agg(case when e ? 'by' then e else e || jsonb_build_object('by', auth.uid()) end)
    from jsonb_array_elements(v_files) e
  ), '[]'::jsonb);

  insert into public.field_uploads as f
    (shot_on, place, memo, project_id, folder_id, folder_url, files, file_count, uploaded_by, status)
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
    '새 자료'
  )
  on conflict (folder_id) do update set
    files = excluded.files,  -- 합치기는 아래 트리거가 함(앞 파일 + 새 파일)
    memo = coalesce(excluded.memo, f.memo),
    place = coalesce(excluded.place, f.place),
    project_id = coalesce(excluded.project_id, f.project_id),
    status = '새 자료',
    updated_at = now()
  returning * into r;

  return r;
end;
$$;

revoke all on function public.field_upload_add(jsonb) from public, anon;
grant execute on function public.field_upload_add(jsonb) to authenticated;

-- 팀원 화면에서 파일 목록을 고치면: 지우지 않고 합침 + 새 파일에 올린 사람
create or replace function private.field_uploads_merge_files()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_add jsonb;
begin
  if auth.uid() is null or new.files is not distinct from old.files then
    return new;
  end if;
  v_add := coalesce((
    select jsonb_agg(case when e ? 'by' then e else e || jsonb_build_object('by', auth.uid()) end)
    from jsonb_array_elements(coalesce(new.files, '[]'::jsonb)) e
    where not exists (
      select 1 from jsonb_array_elements(coalesce(old.files, '[]'::jsonb)) o where o->>'id' = e->>'id'
    )
  ), '[]'::jsonb);
  new.files := coalesce(old.files, '[]'::jsonb) || v_add;
  new.file_count := jsonb_array_length(new.files);
  new.uploaded_by := old.uploaded_by;
  return new;
end;
$$;

revoke all on function private.field_uploads_merge_files() from public, anon, authenticated;

create or replace trigger field_uploads_merge_files
before update of files on public.field_uploads
for each row execute function private.field_uploads_merge_files();

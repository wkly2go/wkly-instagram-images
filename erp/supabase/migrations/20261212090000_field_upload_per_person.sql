-- 현장 사진 기록을 올린 사람마다 한 줄로 (2026-12-12 대표 지시 '사진 올리는거 한사람것만 올리지말고 다 올려줘')
-- 예전: 같은 날 · 같은 프로젝트 폴더면 한 줄을 화면이 읽고 → 덧붙여 → 다시 씀.
--   ① 두 사람이 같은 폴더에 올리면 모두 처음 올린 사람 이름으로 묶였고
--   ② 동시에 저장하면 나중 저장이 앞 저장을 덮어 사진이 기록에서 빠졌음(드라이브에는 있음).
-- 이제: (폴더, 올린 사람)마다 한 줄 · 덧붙이기는 DB 한 문장 안에서(같은 파일 id 는 한 번만).

create unique index if not exists field_uploads_folder_person
  on public.field_uploads (folder_id, uploaded_by);

create or replace function public.field_upload_add(p jsonb)
returns public.field_uploads
language plpgsql
security invoker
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
  on conflict (folder_id, uploaded_by) do update set
    files = f.files || coalesce((
      select jsonb_agg(e)
      from jsonb_array_elements(excluded.files) e
      where not exists (
        select 1 from jsonb_array_elements(f.files) o where o->>'id' = e->>'id'
      )
    ), '[]'::jsonb),
    file_count = jsonb_array_length(f.files) + coalesce((
      select count(*)::int
      from jsonb_array_elements(excluded.files) e
      where not exists (
        select 1 from jsonb_array_elements(f.files) o where o->>'id' = e->>'id'
      )
    ), 0),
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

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
grant execute on function public.field_upload_add(jsonb) to authenticated;;


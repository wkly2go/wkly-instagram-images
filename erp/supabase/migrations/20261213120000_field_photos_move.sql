-- 현장 사진 ↔ 팝업 취재 자료 나누기 (2026-12-13 대표 지시 '현장 사진은 각 프로젝트별 현장 사진 폴더에 저장하고 취재자료는 팝업 취재 자료야 구분해야해'
-- · '취재자료에 저장된 현장사진은 모두 이동시켜').
-- 함수 field-photos-move 가 드라이브 파일을 프로젝트 현장사진 폴더로 옮긴 뒤, 기록(field_uploads)을 한 문장으로 그 폴더에 맞춤.
--  · 옮긴 파일만 빼서 새 폴더 줄에 붙임(그사이 휴대폰이 덧붙인 파일은 예전 줄에 그대로)
--  · 새 폴더 줄이 없고 다 옮겼으면 그 줄의 폴더만 바꿈 · 예전 줄이 비면 emptied = true 를 돌려줌(지우기는 서버 함수가)
create or replace function public.field_upload_moved(p_row uuid, p_folder text, p_ids text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_old public.field_uploads;
  v_moved jsonb;
  v_left jsonb;
  v_to uuid;
begin
  if coalesce(p_folder, '') !~ '^[A-Za-z0-9_-]{10,}$' then
    return jsonb_build_object('ok', false, 'why', 'folder');
  end if;
  select * into v_old from public.field_uploads where id = p_row for update;
  if not found then
    return jsonb_build_object('ok', false, 'why', 'no_row');
  end if;
  select coalesce(jsonb_agg(case when e ? 'by' or v_old.uploaded_by is null then e else e || jsonb_build_object('by', v_old.uploaded_by) end), '[]'::jsonb)
    into v_moved
    from jsonb_array_elements(coalesce(v_old.files, '[]'::jsonb)) e
   where e->>'id' = any(p_ids);
  if jsonb_array_length(v_moved) = 0 then
    return jsonb_build_object('ok', true, 'moved', 0, 'emptied', false);
  end if;
  select coalesce(jsonb_agg(e), '[]'::jsonb)
    into v_left
    from jsonb_array_elements(coalesce(v_old.files, '[]'::jsonb)) e
   where not (e->>'id' = any(p_ids));
  select id into v_to from public.field_uploads where folder_id = p_folder and id <> v_old.id for update;

  if v_to is null and jsonb_array_length(v_left) = 0 then
    update public.field_uploads
       set folder_id = p_folder, folder_url = 'https://drive.google.com/drive/folders/' || p_folder,
           in_project = true, files = v_moved, file_count = jsonb_array_length(v_moved), updated_at = now()
     where id = v_old.id;
    return jsonb_build_object('ok', true, 'moved', jsonb_array_length(v_moved), 'emptied', false);
  end if;

  if v_to is null then
    insert into public.field_uploads (shot_on, place, memo, project_id, folder_id, folder_url, file_count, files, uploaded_by, status, category, in_project)
    values (v_old.shot_on, v_old.place, v_old.memo, v_old.project_id, p_folder, 'https://drive.google.com/drive/folders/' || p_folder,
            jsonb_array_length(v_moved), v_moved, v_old.uploaded_by, v_old.status, v_old.category, true);
  else
    update public.field_uploads t
       set files = t.files || coalesce((
             select jsonb_agg(e) from jsonb_array_elements(v_moved) e
              where not exists (select 1 from jsonb_array_elements(t.files) x where x->>'id' = e->>'id')), '[]'::jsonb),
           in_project = true, updated_at = now()
     where t.id = v_to;
    update public.field_uploads t set file_count = jsonb_array_length(t.files) where t.id = v_to;
  end if;

  update public.field_uploads set files = v_left, file_count = jsonb_array_length(v_left), updated_at = now() where id = v_old.id;
  return jsonb_build_object('ok', true, 'moved', jsonb_array_length(v_moved), 'emptied', jsonb_array_length(v_left) = 0);
end $$;
revoke all on function public.field_upload_moved(uuid, text, text[]) from public, anon, authenticated;
grant execute on function public.field_upload_moved(uuid, text, text[]) to service_role;

-- 10분마다: 옮길 현장 사진(프로젝트가 정해진 휴대폰 촬영 기록 · 아직 프로젝트 폴더 아님 · 프로젝트에 드라이브 폴더 있음)이 있을 때만 함수를 부름
create or replace function private.field_photos_move_tick(p_dry boolean default false)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  if not exists (
    select 1 from public.field_uploads f join public.projects p on p.id = f.project_id
     where not f.in_project and f.memo in ('휴대폰 카메라', '휴대폰 앨범')
       and p.drive_url is not null and jsonb_array_length(f.files) > 0
  ) then
    return null;
  end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/field-photos-move',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := jsonb_build_object('dry', p_dry),
    timeout_milliseconds := 20000);
end $$;
revoke all on function private.field_photos_move_tick(boolean) from public, anon, authenticated;

select cron.schedule('field_photos_move', '9,19,29,39,49,59 * * * *', 'select private.field_photos_move_tick()');
